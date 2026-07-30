import { existsSync, rmSync } from 'node:fs'

import { default as Database } from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'

import { openDb, openForMode, withDb } from './connection.js'
import { cleanupDb, createMigratedDb, setJournalMode } from '../test/fixture.js'

describe('database connections', () => {
  const fixtureDirectories: string[] = []

  afterEach(() => {
    for (const directory of fixtureDirectories.splice(0)) {
      cleanupDb(directory)
    }
  })

  it.each(['DELETE', 'WAL'] as const)(
    'reports the configured %s journal mode on a migrated database',
    (mode) => {
      // Given
      const fixture = createMigratedDb()
      fixtureDirectories.push(fixture.dir)
      setJournalMode(fixture.dbPath, mode)

      // When
      const db = openDb({ dbPath: fixture.dbPath })

      // Then
      try {
        expect(db.journalMode()).toBe(mode.toLowerCase())
      } finally {
        db.close()
      }
    },
  )

  it('allows a readonly connection to select but not write to a DELETE-journal database', () => {
    // Given
    const fixture = createMigratedDb()
    fixtureDirectories.push(fixture.dir)
    setJournalMode(fixture.dbPath, 'DELETE')

    // When
    const db = openDb({ dbPath: fixture.dbPath, readOnlyAttempt: true })

    // Then
    try {
      expect(db.prepare('SELECT 1').pluck().get()).toBe(1)
      const write = (): void => {
        db.prepare(
          'INSERT INTO vault_tags (id, name, type, color, created_at) VALUES (?, ?, ?, ?, ?)',
        ).run('readonly-tag', 'Readonly', 'character', '#000000', 1)
      }
      expect(write).toThrow(Database.SqliteError)
      try {
        write()
      } catch (error) {
        if (!(error instanceof Database.SqliteError)) throw error
        expect(error.code).toBe('SQLITE_READONLY')
      }
    } finally {
      db.close()
    }
  })

  it('falls back to tool-enforced readonly mode when WAL sidecars are unavailable', () => {
    // Given
    const fixture = createMigratedDb()
    fixtureDirectories.push(fixture.dir)
    setJournalMode(fixture.dbPath, 'WAL')
    for (const sidecar of [`${fixture.dbPath}-wal`, `${fixture.dbPath}-shm`]) {
      if (existsSync(sidecar)) {
        rmSync(sidecar)
      }
    }

    // When
    const result = openForMode(fixture.dbPath, true)

    // Then
    try {
      expect(result.readonlyEnforcedBy).toBe('tools')
      expect(result.db.prepare('SELECT 1').pluck().get()).toBe(1)
    } finally {
      result.db.close()
    }
  })

  it('closes a per-call connection after a synchronous callback', () => {
    // Given
    const fixture = createMigratedDb()
    fixtureDirectories.push(fixture.dir)

    // When
    const selectedValue = withDb({ dbPath: fixture.dbPath }, (db) =>
      db.prepare('SELECT 1').pluck().get(),
    )

    // Then
    expect(selectedValue).toBe(1)
  })

  it('mentions a nonexistent path when fileMustExist prevents auto-creation', () => {
    // Given
    const fixture = createMigratedDb()
    fixtureDirectories.push(fixture.dir)
    const missingPath = `${fixture.dbPath}.missing`

    // When
    const open = (): void => {
      openDb({ dbPath: missingPath })
    }

    // Then
    expect(open).toThrow(missingPath)
  })
})
