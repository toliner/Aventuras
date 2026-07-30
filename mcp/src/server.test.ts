import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { openDb } from './db/connection.js'
import { characterRepository, lorebookRepository } from './domain/repositories.js'
import { buildServer } from './server.js'
import {
  cleanupDb,
  createMigratedDb,
  setJournalMode,
  type MigratedDbFixture,
} from './test/fixture.js'
import { RO_TOOL_NAMES } from './tools/index.js'

type ConnectedServer = {
  readonly client: Client
  readonly close: () => Promise<void>
}

function textPayload(result: Awaited<ReturnType<Client['callTool']>>) {
  const text = result.content.find((content) => content.type === 'text')
  if (text?.type !== 'text') {
    throw new Error('Tool response did not contain text content.')
  }
  return JSON.parse(text.text)
}

async function connectReadOnlyServer(dbPath: string): Promise<ConnectedServer> {
  const server = await buildServer({ dbPath, readOnly: true })
  // @modelcontextprotocol/sdk 1.30.0 exports InMemoryTransport.createLinkedPair() here.
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'aventuras-mcp-test', version: '0.1.0' })

  await server.connect(serverTransport)
  await client.connect(clientTransport)

  return { client, close: () => server.close() }
}

describe('MCP read-only server', () => {
  let fixture: MigratedDbFixture
  let connected: ConnectedServer

  beforeAll(async () => {
    // Given: a migrated vault with one character and one lorebook entry.
    fixture = createMigratedDb()
    const db = openDb({ dbPath: fixture.dbPath })
    try {
      characterRepository.insert(db, {
        id: 'character-ada',
        name: 'Ada',
        description: 'A precise cartographer.',
        traits: ['methodical', 'curious'],
        visualDescriptors: {},
        portrait: null,
        tags: ['party'],
        favorite: true,
        source: 'manual',
        originalStoryId: null,
        metadata: null,
        createdAt: 1,
        updatedAt: 2,
      })
      lorebookRepository.insert(db, {
        id: 'lorebook-atlas',
        name: 'Atlas',
        description: 'Places in the expedition.',
        entries: [
          {
            name: 'Northstar',
            type: 'location',
            description: 'A frozen port at the edge of the map.',
            keywords: ['northstar', 'port'],
            aliases: ['The North Star'],
            injectionMode: 'keyword',
            priority: 50,
          },
        ],
        tags: ['world'],
        favorite: false,
        source: 'manual',
        originalFilename: null,
        originalStoryId: null,
        metadata: null,
        createdAt: 3,
        updatedAt: 4,
      })
    } finally {
      db.close()
    }
    setJournalMode(fixture.dbPath, 'DELETE')
    connected = await connectReadOnlyServer(fixture.dbPath)
  })

  afterAll(async () => {
    await connected.close()
    cleanupDb(fixture.dir)
  })

  it('initializes and exposes exactly the read-only tool registry', async () => {
    // Given: an initialized in-process SDK client.
    // When: it asks the server for tools.
    const response = await connected.client.listTools()
    const names = response.tools.map((tool) => tool.name).sort()

    // Then: the registry matches the public read-only catalog exactly.
    expect(names).toEqual(RO_TOOL_NAMES)
  })

  it('returns vault diagnostics when vault_info is called', async () => {
    // Given: the connected read-only server.
    // When: vault_info is called.
    const result = await connected.client.callTool({ name: 'vault_info', arguments: {} })
    const payload = textPayload(result)

    // Then: connection diagnostics and every count are available.
    expect(result.isError).toBeUndefined()
    expect(payload).toMatchObject({
      dbPath: fixture.dbPath,
      readonly: true,
      journalMode: expect.any(String),
      server: { name: 'aventuras-vault', version: '0.1.0' },
      counts: {
        characters: expect.any(Number),
        lorebooks: expect.any(Number),
        lorebookEntries: expect.any(Number),
        scenarios: expect.any(Number),
        scenarioNpcs: expect.any(Number),
        tags: expect.any(Number),
      },
    })
  })

  it('returns compact camelCase character records when characters are listed', async () => {
    // Given: the seeded Ada character.
    // When: list_characters is called.
    const result = await connected.client.callTool({ name: 'list_characters', arguments: {} })
    const payload = textPayload(result)

    // Then: the compact result keeps the repository's camelCase fields.
    expect(result.isError).toBeUndefined()
    expect(payload.characters).toEqual([
      expect.objectContaining({
        id: 'character-ada',
        name: 'Ada',
        tags: ['party'],
        favorite: true,
        description: 'A precise cartographer.',
        traitCount: 2,
      }),
    ])
  })

  it('returns a tool error when a lorebook entry index is invalid', async () => {
    // Given: a lorebook that has one entry.
    // When: read_entry receives an out-of-range index.
    const result = await connected.client.callTool({
      name: 'read_entry',
      arguments: { lorebookId: 'lorebook-atlas', index: 9 },
    })
    const payload = textPayload(result)

    // Then: the validation message identifies the invalid index.
    expect(result.isError).toBe(true)
    expect(payload.error).toContain('index')
  })

  it('returns a non-error not-found payload when a character does not exist', async () => {
    // Given: a missing character id.
    // When: read_character is called.
    const result = await connected.client.callTool({
      name: 'read_character',
      arguments: { characterId: 'missing-character' },
    })
    const payload = textPayload(result)

    // Then: absence is reported as a useful successful lookup result.
    expect(result.isError).toBeUndefined()
    expect(payload).toMatchObject({ found: false, error: expect.stringContaining('not found') })
  })
})
