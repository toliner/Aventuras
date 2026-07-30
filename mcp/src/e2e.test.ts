import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { default as Database } from 'better-sqlite3'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { RO_TOOL_NAMES } from './tools/index.js'
import {
  cleanupDb,
  createMigratedDb,
  setJournalMode,
  type MigratedDbFixture,
} from './test/fixture.js'

type ExitObserver = {
  readonly once: (event: 'exit', listener: (code: number | null) => void) => unknown
}
type ConnectedServer = {
  readonly client: Client
  readonly transport: StdioClientTransport
  readonly exit: Promise<number | null>
}
type SpawnResult = {
  readonly code: number | null
  readonly stdout: string
  readonly stderr: string
}
type ToolRequest<T extends z.ZodType> = {
  readonly name: string
  readonly arguments?: Record<string, unknown>
  readonly schema: T
}

const mcpRoot = resolve(import.meta.dirname, '..')
const temporaryDirectories: string[] = []
const liveServers = new Set<ConnectedServer>()
const successSchema = z.object({ success: z.literal(true) })
const entitySchema = successSchema.extend({ id: z.string().min(1) })
const infoSchema = z.object({
  readonly: z.boolean(),
  journalMode: z.string(),
  counts: z.object({
    characters: z.number().int(),
    lorebooks: z.number().int(),
    lorebookEntries: z.number().int(),
    scenarios: z.number().int(),
    scenarioNpcs: z.number().int(),
    tags: z.number().int(),
  }),
})
const characterListSchema = z.object({
  total: z.number().int(),
  characters: z.array(z.object({ name: z.string(), favorite: z.boolean() })),
})
const entriesSchema = z.object({
  total: z.number().int(),
  entries: z.array(z.object({ index: z.number().int(), name: z.string() })),
})
const toolErrorSchema = z.object({
  isError: z.literal(true),
  content: z.array(z.object({ type: z.literal('text'), text: z.string() })).min(1),
})
const sourceRowSchema = z.object({ source: z.literal('mcp'), updated_at: z.number() })
const tagRowsSchema = z.array(z.object({ name: z.string(), type: z.string() }))

function scrubbedEnvironment(): Record<string, string> {
  const home = mkdtempSync(resolve(tmpdir(), 'aventuras-mcp-e2e-home-'))
  temporaryDirectories.push(home)
  const environment: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) environment[key] = value
  }
  environment.HOME = home
  delete environment.AVENTURAS_DB
  delete environment.XDG_CONFIG_HOME
  delete environment.XDG_DATA_HOME
  return environment
}

function childProcess(transport: StdioClientTransport): ExitObserver {
  const process = Reflect.get(transport, '_process')
  if (
    typeof process !== 'object' ||
    process === null ||
    !('once' in process) ||
    typeof process.once !== 'function'
  ) {
    throw new Error('Stdio client transport did not expose its child process.')
  }
  return process
}

function observeExit(process: ExitObserver): Promise<number | null> {
  return new Promise((resolveExit) => {
    process.once('exit', (code) => resolveExit(code))
  })
}

async function connect(dbPath: string, readOnly = false): Promise<ConnectedServer> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/index.js', '--db', dbPath, ...(readOnly ? ['--read-only'] : [])],
    cwd: mcpRoot,
    env: scrubbedEnvironment(),
    stderr: 'pipe',
  })
  const client = new Client({ name: 'aventuras-mcp-e2e', version: '0.1.0' })
  await client.connect(transport)
  const server = { client, transport, exit: observeExit(childProcess(transport)) }
  liveServers.add(server)
  return server
}

async function close(server: ConnectedServer): Promise<void> {
  liveServers.delete(server)
  await server.transport.close()
  await expect(server.exit).resolves.toBe(0)
}

async function call<T extends z.ZodType>(
  server: ConnectedServer,
  request: ToolRequest<T>,
): Promise<z.infer<T>> {
  const result = await server.client.callTool({
    name: request.name,
    arguments: request.arguments ?? {},
  })
  expect(result.isError).not.toBe(true)
  const content = result.content[0]
  if (content?.type !== 'text') {
    throw new Error(`Expected text content from ${request.name}.`)
  }
  return request.schema.parse(JSON.parse(content.text))
}

function spawnServer(args: readonly string[], env: Record<string, string>): Promise<SpawnResult> {
  const child: ChildProcessWithoutNullStreams = spawn(
    process.execPath,
    ['dist/index.js', ...args],
    {
      cwd: mcpRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  )
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    stdout += chunk
  })
  child.stderr.on('data', (chunk: string) => {
    stderr += chunk
  })
  return new Promise((resolveResult) => {
    child.once('exit', (code) => resolveResult({ code, stdout, stderr }))
  })
}

describe('compiled stdio server end to end', () => {
  let writableFixture: MigratedDbFixture
  let deleteJournalFixture: MigratedDbFixture

  beforeAll(() => {
    rmSync(resolve(mcpRoot, 'dist'), { recursive: true, force: true })
    execFileSync('npm', ['run', 'build'], { cwd: mcpRoot, stdio: 'pipe' })
    writableFixture = createMigratedDb()
    deleteJournalFixture = createMigratedDb()
    setJournalMode(deleteJournalFixture.dbPath, 'DELETE')
  }, 120_000)

  afterEach(async () => {
    for (const server of liveServers) await server.transport.close()
    liveServers.clear()
  })

  afterAll(() => {
    cleanupDb(writableFixture.dir)
    cleanupDb(deleteJournalFixture.dir)
    for (const directory of temporaryDirectories)
      rmSync(directory, { recursive: true, force: true })
  })

  it('drives the read-write tool surface and persists its side effects', async () => {
    // Given: a real compiled stdio server attached to a fresh migrated fixture.
    const server = await connect(writableFixture.dbPath)
    const tools = await server.client.listTools()
    expect(tools.tools).toHaveLength(29)
    const emptyInfo = await call(server, { name: 'vault_info', schema: infoSchema })
    expect(emptyInfo.readonly).toBe(false)
    expect(emptyInfo.counts).toEqual({
      characters: 0,
      lorebooks: 0,
      lorebookEntries: 0,
      scenarios: 0,
      scenarioNpcs: 0,
      tags: 0,
    })

    // When: an MCP client creates and edits each writable vault entity type.
    const aster = await call(server, {
      name: 'create_character',
      arguments: { name: 'Aster', tags: ['chronicle', 'ally'] },
      schema: entitySchema,
    })
    const brin = await call(server, {
      name: 'create_character',
      arguments: { name: 'Brin', tags: ['scout'] },
      schema: entitySchema,
    })
    const lorebook = await call(server, {
      name: 'create_lorebook',
      arguments: { name: 'Chronicle', tags: ['archive'] },
      schema: entitySchema,
    })
    for (const entry of [
      {
        name: 'First Age',
        type: 'event',
        description: 'The first age.',
        keywords: ['first'],
        aliases: [],
        injectionMode: 'keyword',
        priority: 10,
      },
      {
        name: 'Second Age',
        type: 'event',
        description: 'The second age.',
        keywords: ['second'],
        aliases: [],
        injectionMode: 'keyword',
        priority: 10,
      },
    ]) {
      await call(server, {
        name: 'create_entry',
        arguments: { lorebookId: lorebook.id, entry },
        schema: successSchema,
      })
    }
    const scenario = await call(server, {
      name: 'create_scenario',
      arguments: { name: 'Expedition', settingSeed: 'A forgotten road.', tags: ['journey'] },
      schema: entitySchema,
    })
    await call(server, {
      name: 'add_scenario_npc',
      arguments: {
        scenarioId: scenario.id,
        npc: {
          name: 'Guide',
          role: 'guide',
          description: 'Knows the road.',
          relationship: 'ally',
          traits: ['calm'],
        },
      },
      schema: successSchema,
    })
    const populatedInfo = await call(server, { name: 'vault_info', schema: infoSchema })
    expect(populatedInfo.counts).toEqual({
      characters: 2,
      lorebooks: 1,
      lorebookEntries: 2,
      scenarios: 1,
      scenarioNpcs: 1,
      tags: 5,
    })
    const search = await call(server, {
      name: 'search_characters',
      arguments: { query: 'ronic' },
      schema: characterListSchema,
    })
    expect(search.total).toBe(1)
    expect(search.characters[0]?.name).toBe('Aster')

    const db = new Database(writableFixture.dbPath, { fileMustExist: true })
    try {
      const beforeUpdate = sourceRowSchema.parse(
        db.prepare('SELECT source, updated_at FROM character_vault WHERE id = ?').get(brin.id),
      )
      await call(server, {
        name: 'update_character',
        arguments: { characterId: brin.id, favorite: true },
        schema: entitySchema,
      })
      const afterUpdate = sourceRowSchema.parse(
        db.prepare('SELECT source, updated_at FROM character_vault WHERE id = ?').get(brin.id),
      )
      const ordered = await call(server, { name: 'list_characters', schema: characterListSchema })
      await call(server, {
        name: 'merge_entries',
        arguments: {
          lorebookId: lorebook.id,
          indices: [1, 0],
          entry: {
            name: 'Merged Ages',
            type: 'event',
            description: 'The merged ages.',
            keywords: [],
            aliases: [],
            injectionMode: 'always',
            priority: 10,
          },
        },
        schema: successSchema,
      })
      const entries = await call(server, {
        name: 'list_entries',
        arguments: { lorebookId: lorebook.id },
        schema: entriesSchema,
      })
      await call(server, {
        name: 'delete_character',
        arguments: { characterId: aster.id },
        schema: successSchema,
      })
      const finalInfo = await call(server, { name: 'vault_info', schema: infoSchema })

      // Then: listing, merge placement, counters, provenance, tags, and timestamps all reflect the writes.
      expect(afterUpdate.updated_at).toBeGreaterThan(beforeUpdate.updated_at)
      expect(ordered.characters[0]?.name).toBe('Brin')
      expect(ordered.characters[0]?.favorite).toBe(true)
      expect(entries.total).toBe(1)
      expect(entries.entries).toEqual([{ index: 0, name: 'Merged Ages' }])
      expect(finalInfo.counts).toEqual({
        characters: 1,
        lorebooks: 1,
        lorebookEntries: 1,
        scenarios: 1,
        scenarioNpcs: 1,
        tags: 5,
      })
      expect(
        sourceRowSchema.parse(
          db.prepare('SELECT source, updated_at FROM lorebook_vault WHERE id = ?').get(lorebook.id),
        ).source,
      ).toBe('mcp')
      expect(
        sourceRowSchema.parse(
          db.prepare('SELECT source, updated_at FROM scenario_vault WHERE id = ?').get(scenario.id),
        ).source,
      ).toBe('mcp')
      expect(
        tagRowsSchema.parse(
          db.prepare('SELECT name, type FROM vault_tags ORDER BY name, type').all(),
        ),
      ).toEqual(
        expect.arrayContaining([
          { name: 'ally', type: 'character' },
          { name: 'archive', type: 'lorebook' },
          { name: 'chronicle', type: 'character' },
          { name: 'journey', type: 'scenario' },
          { name: 'scout', type: 'character' },
        ]),
      )
    } finally {
      db.close()
    }
    await close(server)
  })

  it('exposes only read tools when started read-only and remains responsive after a write call', async () => {
    // Given: the populated fixture served through the read-only command-line mode.
    const server = await connect(writableFixture.dbPath, true)
    const tools = await server.client.listTools()

    // When: the client attempts an unregistered write tool then performs a read.
    const writeError = toolErrorSchema.parse(
      await server.client.callTool({ name: 'create_character', arguments: { name: 'Blocked' } }),
    )
    const info = await call(server, { name: 'vault_info', schema: infoSchema })

    // Then: the registry is exact and the failed protocol call does not crash the child.
    expect(tools.tools).toHaveLength(13)
    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([...RO_TOOL_NAMES].sort())
    expect(writeError.content[0]?.text).toContain('Tool create_character not found')
    expect(info.readonly).toBe(true)
    expect(info.counts.characters).toBe(1)
    await close(server)
  })

  it('writes successfully against a DELETE-journal fixture', async () => {
    // Given: a migrated fixture explicitly configured without WAL.
    const server = await connect(deleteJournalFixture.dbPath)

    // When: the server reports diagnostics and completes a write roundtrip.
    const before = await call(server, { name: 'vault_info', schema: infoSchema })
    await call(server, {
      name: 'create_character',
      arguments: { name: 'Delete Journal' },
      schema: entitySchema,
    })
    const after = await call(server, { name: 'vault_info', schema: infoSchema })

    // Then: journal detection is lowercase DELETE and writes do not depend on WAL sidecars.
    expect(before.journalMode).toBe('delete')
    expect(before.counts.characters).toBe(0)
    expect(after.journalMode).toBe('delete')
    expect(after.counts.characters).toBe(1)
    await close(server)
  })

  it('fails before protocol startup when no fixture database can be found', async () => {
    // Given: child processes with every discovery environment path removed.
    const explicitMissing = await spawnServer(['--db', '/nonexistent'], scrubbedEnvironment())
    const discoveredMissing = await spawnServer([], scrubbedEnvironment())

    // When: each starts without a usable fixture database.
    // Then: both fail on stderr only and never emit protocol frames to stdout.
    for (const result of [explicitMissing, discoveredMissing]) {
      expect(result.code).toBe(1)
      expect(result.stderr).toContain('Tried:')
      expect(result.stdout).toBe('')
    }
  })
})
