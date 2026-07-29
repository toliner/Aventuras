// allow: SIZE_OK — all migration-compatible row mappings must remain auditable beside their source citations.
import { VaultDataError } from './errors.js'
import type {
  VaultCharacter,
  VaultCharacterSource,
  VaultLorebook,
  VaultLorebookEntry,
  VaultLorebookMetadata,
  VaultLorebookSource,
  VaultScenario,
  VaultScenarioMetadata,
  VaultScenarioNpc,
  VaultScenarioSource,
  VaultTag,
  VaultType,
  VisualDescriptors,
} from './types.js'

export type CharacterRow = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly traits: string | null
  readonly visual_descriptors: string | null
  readonly portrait: string | null
  readonly tags: string | null
  readonly favorite: number
  readonly source: string | null
  readonly original_story_id: string | null
  readonly metadata: string | null
  readonly created_at: number
  readonly updated_at: number
}

export type LorebookRow = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly entries: string | null
  readonly tags: string | null
  readonly favorite: number
  readonly source: string | null
  readonly original_filename: string | null
  readonly original_story_id: string | null
  readonly metadata: string | null
  readonly created_at: number
  readonly updated_at: number
}

export type ScenarioRow = {
  readonly id: string
  readonly name: string
  readonly description: string | null
  readonly setting_seed: string
  readonly npcs: string | null
  readonly primary_character_name: string | null
  readonly first_message: string | null
  readonly alternate_greetings: string | null
  readonly tags: string | null
  readonly favorite: number
  readonly source: string | null
  readonly original_filename: string | null
  readonly metadata: string | null
  readonly created_at: number
  readonly updated_at: number
}

export type TagRow = {
  readonly id: string
  readonly name: string
  readonly type: VaultType
  readonly color: string
  readonly created_at: number
}

type NewVaultCharacter = Omit<VaultCharacter, 'id' | 'createdAt' | 'updatedAt'>
type NewVaultLorebook = Omit<VaultLorebook, 'id' | 'createdAt' | 'updatedAt'>
type NewVaultScenario = Omit<VaultScenario, 'id' | 'createdAt' | 'updatedAt'>

function parseJson<T>(value: string, entity: string, entityId: string, column: string): T {
  try {
    return JSON.parse(value)
  } catch (error) {
    throw new VaultDataError(entity, entityId, column, error)
  }
}

function parseOptionalJson<T>(
  value: string | null,
  fallback: T,
  entity: string,
  entityId: string,
  column: string,
): T {
  if (value === null || value === '') {
    return fallback
  }
  return parseJson<T>(value, entity, entityId, column)
}

function characterSource(source: string | null): VaultCharacterSource {
  if (source === 'import' || source === 'story' || source === 'mcp') {
    return source
  }
  return 'manual'
}

function lorebookSource(source: string | null): VaultLorebookSource {
  if (source === 'story' || source === 'manual' || source === 'mcp') {
    return source
  }
  return 'import'
}

function scenarioSource(source: string | null): VaultScenarioSource {
  if (source === 'wizard' || source === 'manual' || source === 'mcp') {
    return source
  }
  return 'import'
}

// Duplicated verbatim from src/lib/services/database.ts:45-112.
export function migrateVisualDescriptors(data: unknown): VisualDescriptors {
  // Already new format (object with known keys)
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>
    // Check if it has any of our expected keys
    if (
      'face' in obj ||
      'hair' in obj ||
      'eyes' in obj ||
      'build' in obj ||
      'clothing' in obj ||
      'accessories' in obj ||
      'distinguishing' in obj
    ) {
      return data as VisualDescriptors
    }
  }

  // Old format: string array like ["Face: pale skin", "Hair: long brown"]
  if (Array.isArray(data)) {
    const result: VisualDescriptors = {}
    const categoryMap: Record<string, keyof VisualDescriptors> = {
      face: 'face',
      skin: 'face',
      hair: 'hair',
      eyes: 'eyes',
      eye: 'eyes',
      build: 'build',
      height: 'build',
      body: 'build',
      physique: 'build',
      clothing: 'clothing',
      clothes: 'clothing',
      outfit: 'clothing',
      attire: 'clothing',
      accessories: 'accessories',
      accessory: 'accessories',
      distinguishing: 'distinguishing',
      scar: 'distinguishing',
      scars: 'distinguishing',
      marks: 'distinguishing',
      mark: 'distinguishing',
      tattoo: 'distinguishing',
    }

    for (const desc of data) {
      if (typeof desc !== 'string') continue

      // Try to match "Category: value" pattern
      const match = desc.match(/^([A-Za-z\s]+):\s*(.+)$/)
      if (match) {
        const [, category, value] = match
        const key = categoryMap[category.toLowerCase().trim()] || 'distinguishing'
        // Append to existing value if key already exists
        if (result[key]) {
          result[key] = `${result[key]}, ${value.trim()}`
        } else {
          result[key] = value.trim()
        }
      }
    }

    return result
  }

  // Empty or unknown format
  return {}
}

// Duplicated from src/lib/services/database.ts:2965-2983.
export function mapCharacterRow(row: CharacterRow): VaultCharacter {
  const rawDescriptors = row.visual_descriptors
    ? parseJson<unknown>(row.visual_descriptors, 'character', row.id, 'visual_descriptors')
    : null

  return {
    id: row.id,
    name: row.name,
    description: row.description,
    traits: parseOptionalJson<string[]>(row.traits, [], 'character', row.id, 'traits'),
    visualDescriptors: migrateVisualDescriptors(rawDescriptors),
    portrait: row.portrait,
    tags: parseOptionalJson<string[]>(row.tags, [], 'character', row.id, 'tags'),
    favorite: row.favorite === 1,
    source: characterSource(row.source),
    originalStoryId: row.original_story_id,
    metadata: parseOptionalJson<Record<string, unknown> | null>(
      row.metadata,
      null,
      'character',
      row.id,
      'metadata',
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Duplicated from src/lib/services/database.ts:3077-3092.
export function mapLorebookRow(row: LorebookRow): VaultLorebook {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    entries: parseOptionalJson<VaultLorebookEntry[]>(
      row.entries,
      [],
      'lorebook',
      row.id,
      'entries',
    ),
    tags: parseOptionalJson<string[]>(row.tags, [], 'lorebook', row.id, 'tags'),
    favorite: row.favorite === 1,
    source: lorebookSource(row.source),
    originalFilename: row.original_filename,
    originalStoryId: row.original_story_id,
    metadata: parseOptionalJson<VaultLorebookMetadata | null>(
      row.metadata,
      null,
      'lorebook',
      row.id,
      'metadata',
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Duplicated from src/lib/services/database.ts:4023-4041.
export function mapScenarioRow(row: ScenarioRow): VaultScenario {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    settingSeed: row.setting_seed,
    npcs: parseOptionalJson<VaultScenarioNpc[]>(row.npcs, [], 'scenario', row.id, 'npcs'),
    primaryCharacterName: row.primary_character_name || '',
    firstMessage: row.first_message,
    alternateGreetings: parseOptionalJson<string[]>(
      row.alternate_greetings,
      [],
      'scenario',
      row.id,
      'alternate_greetings',
    ),
    tags: parseOptionalJson<string[]>(row.tags, [], 'scenario', row.id, 'tags'),
    favorite: row.favorite === 1,
    source: scenarioSource(row.source),
    originalFilename: row.original_filename,
    metadata: parseOptionalJson<VaultScenarioMetadata | null>(
      row.metadata,
      null,
      'scenario',
      row.id,
      'metadata',
    ),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// Duplicated from src/lib/services/database.ts:4013-4021.
export function mapTagRow(row: TagRow): VaultTag {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    color: row.color,
    createdAt: row.created_at,
  }
}

// Matches the app stores' id/timestamp initialization before database.ts:2879-2904.
export function createVaultCharacter(input: NewVaultCharacter): VaultCharacter {
  const now = Date.now()
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
}

// Matches the app stores' id/timestamp initialization before database.ts:3001-3024.
export function createVaultLorebook(input: NewVaultLorebook): VaultLorebook {
  const now = Date.now()
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
}

// Matches the app stores' id/timestamp initialization before database.ts:3110-3136.
export function createVaultScenario(input: NewVaultScenario): VaultScenario {
  const now = Date.now()
  return { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now }
}

// Duplicated from src/lib/services/database.ts:2879-2904.
export function toCharacterInsertRow(character: VaultCharacter): CharacterRow {
  return {
    id: character.id,
    name: character.name,
    description: character.description,
    traits: JSON.stringify(character.traits),
    visual_descriptors: JSON.stringify(character.visualDescriptors),
    portrait: character.portrait,
    tags: JSON.stringify(character.tags),
    favorite: character.favorite ? 1 : 0,
    source: character.source,
    original_story_id: character.originalStoryId,
    metadata: character.metadata === null ? null : JSON.stringify(character.metadata),
    created_at: character.createdAt,
    updated_at: character.updatedAt,
  }
}

// Duplicated from src/lib/services/database.ts:3001-3024.
export function toLorebookInsertRow(lorebook: VaultLorebook): LorebookRow {
  return {
    id: lorebook.id,
    name: lorebook.name,
    description: lorebook.description,
    entries: JSON.stringify(lorebook.entries),
    tags: JSON.stringify(lorebook.tags),
    favorite: lorebook.favorite ? 1 : 0,
    source: lorebook.source,
    original_filename: lorebook.originalFilename,
    original_story_id: lorebook.originalStoryId,
    metadata: lorebook.metadata === null ? null : JSON.stringify(lorebook.metadata),
    created_at: lorebook.createdAt,
    updated_at: lorebook.updatedAt,
  }
}

// Duplicated from src/lib/services/database.ts:3110-3136.
export function toScenarioInsertRow(scenario: VaultScenario): ScenarioRow {
  return {
    id: scenario.id,
    name: scenario.name,
    description: scenario.description,
    setting_seed: scenario.settingSeed,
    npcs: JSON.stringify(scenario.npcs),
    primary_character_name: scenario.primaryCharacterName,
    first_message: scenario.firstMessage,
    alternate_greetings: JSON.stringify(scenario.alternateGreetings),
    tags: JSON.stringify(scenario.tags),
    favorite: scenario.favorite ? 1 : 0,
    source: scenario.source,
    original_filename: scenario.originalFilename,
    metadata: scenario.metadata === null ? null : JSON.stringify(scenario.metadata),
    created_at: scenario.createdAt,
    updated_at: scenario.updatedAt,
  }
}
