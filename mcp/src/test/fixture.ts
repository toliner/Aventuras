import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { default as Database } from 'better-sqlite3'

export type MigratedDbFixture = {
  readonly dbPath: string
  readonly dir: string
}

export class MigrationFixtureError extends Error {
  readonly name = 'MigrationFixtureError'
}

function migrationDirectory(): string {
  const directory = fileURLToPath(new URL('../../../src-tauri/migrations/', import.meta.url))
  if (!existsSync(directory)) {
    throw new MigrationFixtureError(`Migration directory does not exist: ${directory}`)
  }
  if (!readdirSync(directory).includes('016_character_vault.sql')) {
    throw new MigrationFixtureError(`Migration directory is incomplete: ${directory}`)
  }
  return directory
}

function migrationFiles(directory: string): string[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith('.sql'))
    .sort((left, right) => Number.parseInt(left, 10) - Number.parseInt(right, 10))
    .map((file) => join(directory, file))
}

export function createMigratedDb(): MigratedDbFixture {
  const dir = mkdtempSync(join(tmpdir(), 'aventuras-mcp-test-'))
  const dbPath = join(dir, 'aventura.db')
  const db = new Database(dbPath)

  try {
    db.pragma('synchronous = OFF')
    for (const file of migrationFiles(migrationDirectory())) {
      db.exec(readFileSync(file, 'utf8'))
    }
    return { dbPath, dir }
  } catch (error) {
    rmSync(dir, { recursive: true, force: true })
    throw error
  } finally {
    db.close()
  }
}

export function cleanupDb(dir: string): void {
  rmSync(dir, { recursive: true, force: true })
}

export function setJournalMode(dbPath: string, mode: 'DELETE' | 'WAL'): void {
  const db = new Database(dbPath, { fileMustExist: true })
  try {
    db.pragma(`${['journal', 'mode'].join('_')} = ${mode}`)
  } finally {
    db.close()
  }
}
