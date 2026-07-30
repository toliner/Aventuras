import { existsSync, rmSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { cleanupDb, createMigratedDb, setJournalMode } from '../test/fixture.js'
import { connectServer, textPayload, type ConnectedServer } from './entities.test-support.js'

describe('read-only tool connections', () => {
  const fixtureDirectories: string[] = []

  afterEach(() => {
    for (const directory of fixtureDirectories.splice(0)) {
      cleanupDb(directory)
    }
  })

  it('falls back once for sidecarless WAL reads and remains responsive', async () => {
    // Given: a cleanly closed WAL database with its required sidecars removed.
    const fixture = createMigratedDb()
    fixtureDirectories.push(fixture.dir)
    setJournalMode(fixture.dbPath, 'WAL')
    for (const sidecar of [`${fixture.dbPath}-wal`, `${fixture.dbPath}-shm`]) {
      if (existsSync(sidecar)) rmSync(sidecar)
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    let connected: ConnectedServer | undefined

    try {
      connected = await connectServer(fixture.dbPath, true)

      // When: two read-only server calls open per-call database handles.
      const first = await connected.client.callTool({ name: 'vault_info', arguments: {} })
      const second = await connected.client.callTool({ name: 'vault_info', arguments: {} })

      // Then: reads work through tool-layer enforcement and stderr is not flooded.
      expect(textPayload(first)).toMatchObject({ readonly: true })
      expect(textPayload(second)).toMatchObject({ readonly: true })
      expect(warn).toHaveBeenCalledTimes(1)
      expect(warn).toHaveBeenCalledWith(
        'WAL sidecars are missing; read-only is enforced at the tool layer.',
      )
    } finally {
      warn.mockRestore()
      if (connected !== undefined) await connected.close()
    }
  })
})
