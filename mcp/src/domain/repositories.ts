// allow: SIZE_OK — vault persistence operations share one transaction and mapping boundary.
import type { DatabaseHandle } from '../db/connection.js'
import { ToolInputError } from './errors.js'
import {
  mapCharacterRow,
  mapLorebookRow,
  mapScenarioRow,
  mapTagRow,
  toCharacterInsertRow,
  toLorebookInsertRow,
  toScenarioInsertRow,
  type CharacterRow,
  type LorebookRow,
  type ScenarioRow,
  type TagRow,
} from './mappers.js'
import type {
  VaultCharacter,
  VaultLorebook,
  VaultLorebookEntry,
  VaultScenario,
  VaultScenarioNpc,
  VaultTag,
  VaultType,
} from './types.js'

type SqlValue = string | number | null
type CharacterPatch = Pick<
  Partial<VaultCharacter>,
  | 'name'
  | 'description'
  | 'traits'
  | 'visualDescriptors'
  | 'portrait'
  | 'tags'
  | 'favorite'
  | 'metadata'
>
type LorebookPatch = Pick<
  Partial<VaultLorebook>,
  'name' | 'description' | 'entries' | 'tags' | 'favorite' | 'metadata'
>
type ScenarioPatch = Pick<
  Partial<VaultScenario>,
  | 'name'
  | 'description'
  | 'settingSeed'
  | 'npcs'
  | 'primaryCharacterName'
  | 'firstMessage'
  | 'alternateGreetings'
  | 'tags'
  | 'favorite'
  | 'metadata'
>

export type IndexedNpcUpdate = {
  readonly index: number
  readonly npc: VaultScenarioNpc
}

export type IndexedEntryUpdate = {
  readonly index: number
  readonly entry: VaultLorebookEntry
}

export type EntryMerge = {
  readonly indices: readonly number[]
  readonly entry: VaultLorebookEntry
}

// Duplicated from src/lib/components/vault/prompts/ColorPicker.svelte:18-68.
export const TAG_PALETTE = [
  '#ef4444',
  '#dc2626',
  '#f43f5e',
  '#e11d48',
  '#ec4899',
  '#db2777',
  '#f97316',
  '#ea580c',
  '#f59e0b',
  '#d97706',
  '#eab308',
  '#ca8a04',
  '#84cc16',
  '#65a30d',
  '#22c55e',
  '#16a34a',
  '#10b981',
  '#059669',
  '#14b8a6',
  '#0d9488',
  '#06b6d4',
  '#0891b2',
  '#22d3ee',
  '#67e8f9',
  '#3b82f6',
  '#2563eb',
  '#1d4ed8',
  '#60a5fa',
  '#0ea5e9',
  '#0284c7',
  '#6366f1',
  '#4f46e5',
  '#8b5cf6',
  '#7c3aed',
  '#a855f7',
  '#9333ea',
  '#78716c',
  '#57534e',
  '#64748b',
  '#475569',
  '#a1a1aa',
  '#d4d4d8',
] as const

function serializeJson(value: unknown): string {
  const serialized = JSON.stringify(value)
  if (serialized === undefined) {
    throw new ToolInputError('Tool input cannot be serialized as vault JSON.')
  }
  return serialized
}

function searchRows<Row>(
  db: DatabaseHandle,
  sql: string,
  query: string,
  limit: number | undefined,
): Row[] {
  const pattern = `%${query}%`
  if (limit === undefined) {
    return db.prepare<[string, string, string], Row>(sql).all(pattern, pattern, pattern)
  }
  return db
    .prepare<[string, string, string, number], Row>(`${sql} LIMIT ?`)
    .all(pattern, pattern, pattern, limit)
}

function scenarioSearchRows(
  db: DatabaseHandle,
  query: string,
  limit: number | undefined,
): ScenarioRow[] {
  const sql = `SELECT * FROM scenario_vault WHERE
    name LIKE ? OR description LIKE ? OR tags LIKE ? OR setting_seed LIKE ?
    ORDER BY favorite DESC, updated_at DESC`
  const pattern = `%${query}%`
  if (limit === undefined) {
    return db
      .prepare<[string, string, string, string], ScenarioRow>(sql)
      .all(pattern, pattern, pattern, pattern)
  }
  return db
    .prepare<[string, string, string, string, number], ScenarioRow>(`${sql} LIMIT ?`)
    .all(pattern, pattern, pattern, pattern, limit)
}

function validRange(length: number): string {
  return length === 0 ? 'empty' : `0-${length - 1}`
}

function requireIndex(kind: string, index: number, length: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= length) {
    throw new ToolInputError(
      `${kind} index ${index} out of range (valid range: ${validRange(length)})`,
    )
  }
}

// Duplicated from src/lib/services/database.ts:2865-2983.
function listCharacters(db: DatabaseHandle): VaultCharacter[] {
  return db
    .prepare<
      [],
      CharacterRow
    >('SELECT * FROM character_vault ORDER BY favorite DESC, updated_at DESC')
    .all()
    .map(mapCharacterRow)
}

function getCharacterById(db: DatabaseHandle, id: string): VaultCharacter | null {
  const row = db
    .prepare<[string], CharacterRow>('SELECT * FROM character_vault WHERE id = ?')
    .get(id)
  return row === undefined ? null : mapCharacterRow(row)
}

// Duplicated from src/lib/services/database.ts:2879-2904.
function insertCharacter(db: DatabaseHandle, character: VaultCharacter): void {
  const row = toCharacterInsertRow(character)
  db.prepare(
    `INSERT INTO character_vault (
      id, name, description, traits, visual_descriptors, portrait, tags, favorite, source,
      original_story_id, metadata, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.name,
    row.description,
    row.traits,
    row.visual_descriptors,
    row.portrait,
    row.tags,
    row.favorite,
    row.source,
    row.original_story_id,
    row.metadata,
    row.created_at,
    row.updated_at,
  )
}

// Duplicated from src/lib/services/database.ts:2906-2946.
function updateCharacterPartial(db: DatabaseHandle, id: string, patch: CharacterPatch): void {
  const clauses = ['updated_at = ?']
  const values: SqlValue[] = [Date.now()]

  if (patch.name !== undefined) {
    clauses.push('name = ?')
    values.push(patch.name)
  }
  if (patch.description !== undefined) {
    clauses.push('description = ?')
    values.push(patch.description)
  }
  if (patch.traits !== undefined) {
    clauses.push('traits = ?')
    values.push(serializeJson(patch.traits))
  }
  if (patch.visualDescriptors !== undefined) {
    clauses.push('visual_descriptors = ?')
    values.push(serializeJson(patch.visualDescriptors))
  }
  if (patch.portrait !== undefined) {
    clauses.push('portrait = ?')
    values.push(patch.portrait)
  }
  if (patch.tags !== undefined) {
    clauses.push('tags = ?')
    values.push(serializeJson(patch.tags))
  }
  if (patch.favorite !== undefined) {
    clauses.push('favorite = ?')
    values.push(patch.favorite ? 1 : 0)
  }
  if (patch.metadata !== undefined) {
    clauses.push('metadata = ?')
    values.push(patch.metadata === null ? null : serializeJson(patch.metadata))
  }

  values.push(id)
  db.prepare(`UPDATE character_vault SET ${clauses.join(', ')} WHERE id = ?`).run(...values)
}

function removeCharacter(db: DatabaseHandle, id: string): void {
  db.prepare('DELETE FROM character_vault WHERE id = ?').run(id)
}

// Duplicated from src/lib/services/database.ts:2953-2963.
function searchCharacters(db: DatabaseHandle, query: string, limit?: number): VaultCharacter[] {
  return searchRows<CharacterRow>(
    db,
    `SELECT * FROM character_vault WHERE
      name LIKE ? OR description LIKE ? OR tags LIKE ?
      ORDER BY favorite DESC, updated_at DESC`,
    query,
    limit,
  ).map(mapCharacterRow)
}

export const characterRepository = {
  list: listCharacters,
  getById: getCharacterById,
  insert: insertCharacter,
  updatePartial: updateCharacterPartial,
  remove: removeCharacter,
  search: searchCharacters,
} as const

// Duplicated from src/lib/services/database.ts:2987-3092.
function listLorebooks(db: DatabaseHandle): VaultLorebook[] {
  return db
    .prepare<
      [],
      LorebookRow
    >('SELECT * FROM lorebook_vault ORDER BY favorite DESC, updated_at DESC')
    .all()
    .map(mapLorebookRow)
}

function getLorebookById(db: DatabaseHandle, id: string): VaultLorebook | null {
  const row = db.prepare<[string], LorebookRow>('SELECT * FROM lorebook_vault WHERE id = ?').get(id)
  return row === undefined ? null : mapLorebookRow(row)
}

// Duplicated from src/lib/services/database.ts:3001-3024.
function insertLorebook(db: DatabaseHandle, lorebook: VaultLorebook): void {
  const row = toLorebookInsertRow(lorebook)
  db.prepare(
    `INSERT INTO lorebook_vault (
      id, name, description, entries, tags, favorite, source, original_filename, original_story_id,
      metadata, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.name,
    row.description,
    row.entries,
    row.tags,
    row.favorite,
    row.source,
    row.original_filename,
    row.original_story_id,
    row.metadata,
    row.created_at,
    row.updated_at,
  )
}

// Duplicated from src/lib/services/database.ts:3026-3058.
function updateLorebookPartial(db: DatabaseHandle, id: string, patch: LorebookPatch): void {
  const clauses = ['updated_at = ?']
  const values: SqlValue[] = [Date.now()]

  if (patch.name !== undefined) {
    clauses.push('name = ?')
    values.push(patch.name)
  }
  if (patch.description !== undefined) {
    clauses.push('description = ?')
    values.push(patch.description)
  }
  if (patch.entries !== undefined) {
    clauses.push('entries = ?')
    values.push(serializeJson(patch.entries))
  }
  if (patch.tags !== undefined) {
    clauses.push('tags = ?')
    values.push(serializeJson(patch.tags))
  }
  if (patch.favorite !== undefined) {
    clauses.push('favorite = ?')
    values.push(patch.favorite ? 1 : 0)
  }
  if (patch.metadata !== undefined) {
    clauses.push('metadata = ?')
    values.push(patch.metadata === null ? null : serializeJson(patch.metadata))
  }

  values.push(id)
  db.prepare(`UPDATE lorebook_vault SET ${clauses.join(', ')} WHERE id = ?`).run(...values)
}

function removeLorebook(db: DatabaseHandle, id: string): void {
  db.prepare('DELETE FROM lorebook_vault WHERE id = ?').run(id)
}

// Duplicated from src/lib/services/database.ts:3065-3075.
function searchLorebooks(db: DatabaseHandle, query: string, limit?: number): VaultLorebook[] {
  return searchRows<LorebookRow>(
    db,
    `SELECT * FROM lorebook_vault WHERE
      name LIKE ? OR description LIKE ? OR tags LIKE ?
      ORDER BY favorite DESC, updated_at DESC`,
    query,
    limit,
  ).map(mapLorebookRow)
}

export const lorebookRepository = {
  list: listLorebooks,
  getById: getLorebookById,
  insert: insertLorebook,
  updatePartial: updateLorebookPartial,
  remove: removeLorebook,
  search: searchLorebooks,
} as const

// Duplicated from src/lib/services/database.ts:3096-3186.
function listScenarios(db: DatabaseHandle): VaultScenario[] {
  return db
    .prepare<
      [],
      ScenarioRow
    >('SELECT * FROM scenario_vault ORDER BY favorite DESC, updated_at DESC')
    .all()
    .map(mapScenarioRow)
}

function getScenarioById(db: DatabaseHandle, id: string): VaultScenario | null {
  const row = db.prepare<[string], ScenarioRow>('SELECT * FROM scenario_vault WHERE id = ?').get(id)
  return row === undefined ? null : mapScenarioRow(row)
}

// Duplicated from src/lib/services/database.ts:3110-3136.
function insertScenario(db: DatabaseHandle, scenario: VaultScenario): void {
  const row = toScenarioInsertRow(scenario)
  db.prepare(
    `INSERT INTO scenario_vault (
      id, name, description, setting_seed, npcs, primary_character_name, first_message,
      alternate_greetings, tags, favorite, source, original_filename, metadata, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id,
    row.name,
    row.description,
    row.setting_seed,
    row.npcs,
    row.primary_character_name,
    row.first_message,
    row.alternate_greetings,
    row.tags,
    row.favorite,
    row.source,
    row.original_filename,
    row.metadata,
    row.created_at,
    row.updated_at,
  )
}

// Duplicated from src/lib/services/database.ts:3138-3186.
function updateScenarioPartial(db: DatabaseHandle, id: string, patch: ScenarioPatch): void {
  const clauses = ['updated_at = ?']
  const values: SqlValue[] = [Date.now()]

  if (patch.name !== undefined) {
    clauses.push('name = ?')
    values.push(patch.name)
  }
  if (patch.description !== undefined) {
    clauses.push('description = ?')
    values.push(patch.description)
  }
  if (patch.settingSeed !== undefined) {
    clauses.push('setting_seed = ?')
    values.push(patch.settingSeed)
  }
  if (patch.npcs !== undefined) {
    clauses.push('npcs = ?')
    values.push(serializeJson(patch.npcs))
  }
  if (patch.primaryCharacterName !== undefined) {
    clauses.push('primary_character_name = ?')
    values.push(patch.primaryCharacterName)
  }
  if (patch.firstMessage !== undefined) {
    clauses.push('first_message = ?')
    values.push(patch.firstMessage)
  }
  if (patch.alternateGreetings !== undefined) {
    clauses.push('alternate_greetings = ?')
    values.push(serializeJson(patch.alternateGreetings))
  }
  if (patch.tags !== undefined) {
    clauses.push('tags = ?')
    values.push(serializeJson(patch.tags))
  }
  if (patch.favorite !== undefined) {
    clauses.push('favorite = ?')
    values.push(patch.favorite ? 1 : 0)
  }
  if (patch.metadata !== undefined) {
    clauses.push('metadata = ?')
    values.push(patch.metadata === null ? null : serializeJson(patch.metadata))
  }

  values.push(id)
  db.prepare(`UPDATE scenario_vault SET ${clauses.join(', ')} WHERE id = ?`).run(...values)
}

function removeScenario(db: DatabaseHandle, id: string): void {
  db.prepare('DELETE FROM scenario_vault WHERE id = ?').run(id)
}

// Duplicated from src/lib/services/database.ts:3193-3203.
function searchScenarios(db: DatabaseHandle, query: string, limit?: number): VaultScenario[] {
  return scenarioSearchRows(db, query, limit).map(mapScenarioRow)
}

export const scenarioRepository = {
  list: listScenarios,
  getById: getScenarioById,
  insert: insertScenario,
  updatePartial: updateScenarioPartial,
  remove: removeScenario,
  search: searchScenarios,
} as const

export function withEntries(
  db: DatabaseHandle,
  lorebookId: string,
  mutate: (entries: VaultLorebookEntry[]) => void,
): void {
  const transaction = db.transaction(
    (id: string, apply: (entries: VaultLorebookEntry[]) => void) => {
      const row = db
        .prepare<[string], LorebookRow>('SELECT * FROM lorebook_vault WHERE id = ?')
        .get(id)
      if (row === undefined) {
        throw new ToolInputError(
          `Lorebook ${id} was not found. List lorebooks and retry with a valid id.`,
        )
      }
      const entries = mapLorebookRow(row).entries
      apply(entries)
      db.prepare('UPDATE lorebook_vault SET entries = ?, updated_at = ? WHERE id = ?').run(
        serializeJson(entries),
        Date.now(),
        id,
      )
    },
  )
  transaction.immediate(lorebookId, mutate)
}

export function appendEntry(
  db: DatabaseHandle,
  lorebookId: string,
  entry: VaultLorebookEntry,
): void {
  withEntries(db, lorebookId, (entries) => entries.push(entry))
}

export function updateEntry(
  db: DatabaseHandle,
  lorebookId: string,
  update: IndexedEntryUpdate,
): void {
  withEntries(db, lorebookId, (entries) => {
    requireIndex('Entry', update.index, entries.length)
    entries[update.index] = update.entry
  })
}

export function removeEntry(db: DatabaseHandle, lorebookId: string, index: number): void {
  withEntries(db, lorebookId, (entries) => {
    requireIndex('Entry', index, entries.length)
    entries.splice(index, 1)
  })
}

export function mergeEntries(db: DatabaseHandle, lorebookId: string, merge: EntryMerge): void {
  withEntries(db, lorebookId, (entries) => {
    if (merge.indices.length < 2) {
      throw new ToolInputError('Entry merge requires at least two indices.')
    }
    const selected = new Set(merge.indices)
    if (selected.size !== merge.indices.length) {
      throw new ToolInputError('Entry merge indices must be distinct.')
    }
    for (const index of merge.indices) {
      requireIndex('Entry', index, entries.length)
    }
    const target = Math.min(...merge.indices)
    const mergedEntries = entries.flatMap((entry, index) => {
      if (index === target) {
        return [merge.entry]
      }
      return selected.has(index) ? [] : [entry]
    })
    entries.splice(0, entries.length, ...mergedEntries)
  })
}

export function withNpcs(
  db: DatabaseHandle,
  scenarioId: string,
  mutate: (npcs: VaultScenarioNpc[]) => void,
): void {
  const transaction = db.transaction((id: string, apply: (npcs: VaultScenarioNpc[]) => void) => {
    const row = db
      .prepare<[string], ScenarioRow>('SELECT * FROM scenario_vault WHERE id = ?')
      .get(id)
    if (row === undefined) {
      throw new ToolInputError(
        `Scenario ${id} was not found. List scenarios and retry with a valid id.`,
      )
    }
    const npcs = mapScenarioRow(row).npcs
    apply(npcs)
    db.prepare('UPDATE scenario_vault SET npcs = ?, updated_at = ? WHERE id = ?').run(
      serializeJson(npcs),
      Date.now(),
      id,
    )
  })
  transaction.immediate(scenarioId, mutate)
}

export function appendNpc(db: DatabaseHandle, scenarioId: string, npc: VaultScenarioNpc): void {
  withNpcs(db, scenarioId, (npcs) => npcs.push(npc))
}

export function updateNpc(db: DatabaseHandle, scenarioId: string, update: IndexedNpcUpdate): void {
  withNpcs(db, scenarioId, (npcs) => {
    requireIndex('NPC', update.index, npcs.length)
    npcs[update.index] = update.npc
  })
}

export function removeNpc(db: DatabaseHandle, scenarioId: string, index: number): void {
  withNpcs(db, scenarioId, (npcs) => {
    requireIndex('NPC', index, npcs.length)
    npcs.splice(index, 1)
  })
}

// Duplicated from src/lib/services/database.ts:3207-3224, with INSERT OR IGNORE for the unique registry.
export function ensureTagRegistry(
  db: DatabaseHandle,
  tags: readonly string[],
  type: VaultType,
): void {
  const insert = db.prepare(
    'INSERT OR IGNORE INTO vault_tags (id, name, type, color, created_at) VALUES (?, ?, ?, ?, ?)',
  )
  tags.forEach((name, index) => {
    insert.run(crypto.randomUUID(), name, type, TAG_PALETTE[index % TAG_PALETTE.length], Date.now())
  })
}

// Duplicated from src/lib/services/database.ts:3207-3216.
export function listTags(db: DatabaseHandle, type?: VaultType): VaultTag[] {
  if (type === undefined) {
    return db
      .prepare<[], TagRow>('SELECT * FROM vault_tags ORDER BY type ASC, name ASC')
      .all()
      .map(mapTagRow)
  }
  return db
    .prepare<[VaultType], TagRow>('SELECT * FROM vault_tags WHERE type = ? ORDER BY name ASC')
    .all(type)
    .map(mapTagRow)
}

export const tagRepository = {
  ensure: ensureTagRegistry,
  list: listTags,
} as const

export function stampCreate(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return { ...(metadata ?? {}), createdBy: 'aventuras-mcp' }
}

export function stampUpdate(
  metadata: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  return { ...(metadata ?? {}), lastEditedBy: 'aventuras-mcp' }
}
