import { default as Database } from 'better-sqlite3'
import { existsSync } from 'node:fs'

export type DatabaseHandle = Database.Database & {
  readonly journalMode: () => string
}

export type OpenDbOptions = {
  readonly dbPath: string
  readonly readOnlyAttempt?: boolean
}

export type OpenForModeResult = {
  readonly db: DatabaseHandle
  readonly readonlyEnforcedBy: 'connection' | 'tools'
}

export class DatabaseOpenError extends Error {
  readonly name = 'DatabaseOpenError'
  readonly code: string | undefined

  constructor(
    readonly dbPath: string,
    cause: unknown,
  ) {
    super(`Unable to open Aventuras database at ${dbPath}: ${errorMessage(cause)}`, { cause })
    this.code = sqliteErrorCode(cause)
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return String(error)
}

function sqliteErrorCode(error: unknown): string | undefined {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code
  }
  return undefined
}

function journalMode(db: Database.Database): string {
  return String(db.pragma('journal_mode', { simple: true })).toLowerCase()
}

function withJournalMode(db: Database.Database): DatabaseHandle {
  return Object.assign(db, { journalMode: () => journalMode(db) })
}

function sidecarsAreMissing(dbPath: string): boolean {
  return !existsSync(`${dbPath}-wal`) || !existsSync(`${dbPath}-shm`)
}

function openWithToolEnforcedReadonly(dbPath: string): OpenForModeResult {
  return { db: openDb({ dbPath }), readonlyEnforcedBy: 'tools' }
}

export function openDb(options: OpenDbOptions): DatabaseHandle {
  let db: Database.Database | undefined
  try {
    db = new Database(options.dbPath, {
      fileMustExist: true,
      timeout: 30000,
      readonly: !!options.readOnlyAttempt,
    })
    db.pragma('foreign_keys = ON')
    if (
      options.readOnlyAttempt &&
      sidecarsAreMissing(options.dbPath) &&
      journalMode(db) === 'wal'
    ) {
      throw Object.assign(new Error('WAL sidecars are unavailable for a read-only connection.'), {
        code: 'SQLITE_CANTOPEN',
      })
    }
    return withJournalMode(db)
  } catch (error) {
    db?.close()
    throw new DatabaseOpenError(options.dbPath, error)
  }
}

export function openForMode(dbPath: string, wantReadOnly: boolean): OpenForModeResult {
  if (!wantReadOnly) {
    return { db: openDb({ dbPath }), readonlyEnforcedBy: 'connection' }
  }

  try {
    const sidecarsMissingBeforeOpen = sidecarsAreMissing(dbPath)
    const db = openDb({ dbPath, readOnlyAttempt: true })
    if (sidecarsMissingBeforeOpen && db.journalMode() === 'wal') {
      db.close()
      return openWithToolEnforcedReadonly(dbPath)
    }
    return { db, readonlyEnforcedBy: 'connection' }
  } catch (error) {
    if (!(error instanceof DatabaseOpenError) || error.code !== 'SQLITE_CANTOPEN') {
      throw error
    }
    return openWithToolEnforcedReadonly(dbPath)
  }
}

export function withDb<T>(options: OpenDbOptions, fn: (db: DatabaseHandle) => T): T {
  const db = openDb(options)
  try {
    return fn(db)
  } finally {
    db.close()
  }
}
