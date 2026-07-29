import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cleanupDb, createMigratedDb, type MigratedDbFixture } from './test/fixture.js'

type JsonLineObserver = {
  readonly lines: unknown[]
  readonly stderr: { text: string }
  readonly waitForResponse: (id: number) => Promise<unknown>
}

const packageRoot = resolve(import.meta.dirname, '..')
const entrypoint = resolve(packageRoot, 'dist/index.js')

function isResponseWithId(value: unknown, id: number): boolean {
  return typeof value === 'object' && value !== null && 'id' in value && value.id === id
}

function observeJsonLines(child: ChildProcessWithoutNullStreams): JsonLineObserver {
  const lines: unknown[] = []
  const stderr = { text: '' }
  const waiters: (() => void)[] = []
  let buffer = ''

  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    buffer += chunk
    const fragments = buffer.split('\n')
    buffer = fragments.pop() ?? ''
    for (const fragment of fragments) {
      if (fragment !== '') {
        lines.push(JSON.parse(fragment))
      }
    }
    for (const notify of waiters) {
      notify()
    }
  })
  child.stderr.on('data', (chunk: string) => {
    stderr.text += chunk
  })

  return {
    lines,
    stderr,
    waitForResponse: (id) =>
      new Promise((resolve) => {
        const check = (): void => {
          const response = lines.find((line) => isResponseWithId(line, id))
          if (response !== undefined) {
            resolve(response)
          }
        }
        waiters.push(check)
        check()
      }),
  }
}

function waitForExit(child: ChildProcessWithoutNullStreams): Promise<number | null> {
  return new Promise((resolve) => {
    child.once('exit', (code) => resolve(code))
  })
}

function spawnServer(args: readonly string[], env = process.env): ChildProcessWithoutNullStreams {
  return spawn(process.execPath, [entrypoint, ...args], {
    cwd: packageRoot,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
}

function writeRequest(child: ChildProcessWithoutNullStreams, request: object): void {
  child.stdin.write(`${JSON.stringify(request)}\n`)
}

describe('stdio JSON-RPC framing', () => {
  let fixture: MigratedDbFixture

  beforeAll(() => {
    // Given: a freshly compiled server and migrated database fixture.
    rmSync(resolve(packageRoot, 'dist'), { recursive: true, force: true })
    execFileSync('npm', ['run', 'build'], { cwd: packageRoot, stdio: 'pipe' })
    fixture = createMigratedDb()
  })

  afterAll(() => {
    cleanupDb(fixture.dir)
  })

  it('keeps stdout JSON-framed through initialize, tools, malformed input, and shutdown', async () => {
    // Given: a read-only stdio child process.
    const child = spawnServer(['--db', fixture.dbPath, '--read-only'])
    const observer = observeJsonLines(child)

    // When: JSON-RPC requests and one malformed line are sent over stdin.
    writeRequest(child, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'framing-test', version: '0.1.0' },
      },
    })
    writeRequest(child, { jsonrpc: '2.0', method: 'notifications/initialized' })
    writeRequest(child, { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
    writeRequest(child, {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'vault_info', arguments: {} },
    })
    child.stdin.write('not json\n')
    writeRequest(child, { jsonrpc: '2.0', id: 4, method: 'tools/list', params: {} })
    await observer.waitForResponse(4)

    // Then: every stdout line remains parseable JSON, diagnostics use stderr, and SIGTERM exits cleanly.
    expect(observer.lines.length).toBeGreaterThanOrEqual(3)
    expect(observer.stderr.text).not.toBe('')
    child.kill('SIGTERM')
    await expect(waitForExit(child)).resolves.toBe(0)
  })

  it('reports missing vault discovery to stderr without starting JSON-RPC', async () => {
    // Given: a clean home directory with no vault path environment overrides.
    const home = mkdtempSync(resolve(tmpdir(), 'aventuras-mcp-empty-home-'))
    const environment = { ...process.env, HOME: home }
    delete environment.XDG_CONFIG_HOME
    delete environment.XDG_DATA_HOME
    delete environment.AVENTURAS_DB
    const child = spawnServer([], environment)
    const observer = observeJsonLines(child)

    // When: the server starts without an explicit database.
    const exitCode = await waitForExit(child)

    // Then: discovery fails before any JSON-RPC output is emitted.
    expect(exitCode).toBe(1)
    expect(observer.stderr.text).toContain('Tried:')
    expect(observer.lines).toEqual([])
    rmSync(home, { recursive: true, force: true })
  })
})
