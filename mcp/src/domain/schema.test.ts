import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { openDb, type DatabaseHandle } from '../db/connection.js'
import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'

// from 023_simplify_character_vault.sql final shape
const characterVaultColumns = [
  'id',
  'name',
  'description',
  'traits',
  'visual_descriptors',
  'portrait',
  'tags',
  'favorite',
  'source',
  'original_story_id',
  'metadata',
  'created_at',
  'updated_at',
] as const

// from 017_lorebook_vault.sql final shape
const lorebookVaultColumns = [
  'id',
  'name',
  'description',
  'entries',
  'tags',
  'favorite',
  'source',
  'original_filename',
  'original_story_id',
  'metadata',
  'created_at',
  'updated_at',
] as const

// from 018_scenario_vault.sql and 039_scenario_starting_time.sql
const scenarioVaultColumns = [
  'id',
  'name',
  'description',
  'setting_seed',
  'npcs',
  'primary_character_name',
  'first_message',
  'alternate_greetings',
  'tags',
  'favorite',
  'source',
  'original_filename',
  'metadata',
  'created_at',
  'updated_at',
  'starting_time',
] as const

// from 022_vault_tags.sql final shape
const vaultTagsColumns = ['id', 'name', 'type', 'color', 'created_at'] as const

type TableInfoRow = {
  readonly name: string
}

function columnNames(db: DatabaseHandle, table: string): string[] {
  return db
    .prepare<[], TableInfoRow>(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row.name)
}

describe('vault schema contract', () => {
  let fixture: MigratedDbFixture
  let db: DatabaseHandle

  beforeAll(() => {
    fixture = createMigratedDb()
    db = openDb({ dbPath: fixture.dbPath })
  })

  afterAll(() => {
    db.close()
    cleanupDb(fixture.dir)
  })

  it('matches the four migration-authoritative vault table shapes', () => {
    // Given / When / Then
    expect(columnNames(db, 'character_vault')).toEqual(characterVaultColumns)
    expect(columnNames(db, 'lorebook_vault')).toEqual(lorebookVaultColumns)
    expect(columnNames(db, 'scenario_vault')).toEqual(scenarioVaultColumns)
    expect(columnNames(db, 'vault_tags')).toEqual(vaultTagsColumns)
  })
})
