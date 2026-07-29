// allow: SIZE_OK — the approved acceptance matrix intentionally keeps cross-entity transaction proofs together.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { openDb, type DatabaseHandle } from '../db/connection.js'
import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import { ToolInputError, VaultDataError } from './errors.js'
import { createVaultCharacter, createVaultLorebook, createVaultScenario } from './mappers.js'
import {
  TAG_PALETTE,
  appendNpc,
  characterRepository,
  ensureTagRegistry,
  lorebookRepository,
  mergeEntries,
  removeNpc,
  scenarioRepository,
  stampCreate,
  updateNpc,
  withNpcs,
} from './repositories.js'
import type { VaultScenarioNpc } from './types.js'

type StoredCharacter = {
  readonly favorite: number
  readonly tags: string
  readonly updated_at: number
}

const entry = (name: string, description: string) => ({
  name,
  type: 'concept' as const,
  description,
  keywords: [name.toLowerCase()],
  aliases: [],
  injectionMode: 'keyword' as const,
  priority: 1,
})

const npc = (name: string): VaultScenarioNpc => ({
  name,
  role: 'guide',
  description: `${name} guides the party.`,
  relationship: 'ally',
  traits: ['patient'],
})

describe('vault repositories', () => {
  let fixture: MigratedDbFixture
  let db: DatabaseHandle

  beforeEach(() => {
    fixture = createMigratedDb()
    db = openDb({ dbPath: fixture.dbPath })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    db.close()
    cleanupDb(fixture.dir)
  })

  it('round-trips a character and stores its SQLite representation', () => {
    // Given
    const clock = vi.spyOn(Date, 'now').mockReturnValue(100)
    const character = createVaultCharacter({
      name: 'Mira',
      description: 'A cartographer',
      traits: ['precise'],
      visualDescriptors: { face: 'pale' },
      portrait: null,
      tags: ['map'],
      favorite: true,
      source: 'mcp',
      originalStoryId: null,
      metadata: { source: 'test' },
    })
    characterRepository.insert(db, character)

    // When
    clock.mockReturnValue(200)
    characterRepository.updatePartial(db, character.id, { favorite: false, tags: ['updated'] })

    // Then
    const stored = db
      .prepare<
        [string],
        StoredCharacter
      >('SELECT favorite, tags, updated_at FROM character_vault WHERE id = ?')
      .get(character.id)
    expect(stored).toEqual({ favorite: 0, tags: '["updated"]', updated_at: 200 })
    expect(stored?.updated_at).toBeGreaterThan(character.createdAt)
    expect(characterRepository.list(db)).toHaveLength(1)
    expect(characterRepository.search(db, 'updated')).toHaveLength(1)
    characterRepository.remove(db, character.id)
    expect(characterRepository.getById(db, character.id)).toBeNull()
  })

  it('round-trips a lorebook and bumps updated_at on partial updates', () => {
    // Given
    const clock = vi.spyOn(Date, 'now').mockReturnValue(300)
    const lorebook = createVaultLorebook({
      name: 'Atlas',
      description: 'World facts',
      entries: [entry('Road', 'Old road')],
      tags: ['atlas'],
      favorite: false,
      source: 'manual',
      originalFilename: null,
      originalStoryId: null,
      metadata: null,
    })
    lorebookRepository.insert(db, lorebook)

    // When
    clock.mockReturnValue(400)
    lorebookRepository.updatePartial(db, lorebook.id, { tags: ['revised'] })

    // Then
    const stored = db
      .prepare<
        [string],
        StoredCharacter
      >('SELECT favorite, tags, updated_at FROM lorebook_vault WHERE id = ?')
      .get(lorebook.id)
    expect(stored).toEqual({ favorite: 0, tags: '["revised"]', updated_at: 400 })
    expect(stored?.updated_at).toBeGreaterThan(lorebook.createdAt)
    expect(lorebookRepository.list(db)).toHaveLength(1)
    expect(lorebookRepository.search(db, 'revised')).toHaveLength(1)
    lorebookRepository.remove(db, lorebook.id)
    expect(lorebookRepository.getById(db, lorebook.id)).toBeNull()
  })

  it('preserves mcp lorebook provenance on readback', () => {
    // Given
    const lorebook = createVaultLorebook({
      name: 'MCP Atlas',
      description: null,
      entries: [],
      tags: [],
      favorite: false,
      source: 'mcp',
      originalFilename: null,
      originalStoryId: null,
      metadata: {
        format: 'unknown',
        totalEntries: 0,
        entryBreakdown: {
          character: 0,
          location: 0,
          item: 0,
          faction: 0,
          concept: 0,
          event: 0,
        },
        ...stampCreate({}),
      },
    })
    lorebookRepository.insert(db, lorebook)

    // When
    const stored = db
      .prepare<
        [string],
        { readonly source: string }
      >('SELECT source FROM lorebook_vault WHERE id = ?')
      .get(lorebook.id)
    const readback = lorebookRepository.getById(db, lorebook.id)

    // Then
    expect(stored?.source).toBe('mcp')
    expect(readback?.source).toBe('mcp')
    expect(readback?.metadata).toMatchObject({ createdBy: 'aventuras-mcp' })
  })

  it('round-trips a scenario and bumps updated_at on partial updates', () => {
    // Given
    const clock = vi.spyOn(Date, 'now').mockReturnValue(500)
    const scenario = createVaultScenario({
      name: 'Crossroads',
      description: 'A night journey',
      settingSeed: 'A road divides under rain.',
      npcs: [npc('Ari')],
      primaryCharacterName: 'Ari',
      firstMessage: null,
      alternateGreetings: [],
      tags: ['travel'],
      favorite: false,
      source: 'mcp',
      originalFilename: null,
      metadata: null,
    })
    scenarioRepository.insert(db, scenario)

    // When
    clock.mockReturnValue(600)
    scenarioRepository.updatePartial(db, scenario.id, { favorite: true })

    // Then
    const stored = db
      .prepare<
        [string],
        StoredCharacter
      >('SELECT favorite, tags, updated_at FROM scenario_vault WHERE id = ?')
      .get(scenario.id)
    expect(stored).toEqual({ favorite: 1, tags: '["travel"]', updated_at: 600 })
    expect(stored?.updated_at).toBeGreaterThan(scenario.createdAt)
    expect(scenarioRepository.list(db)).toHaveLength(1)
    expect(scenarioRepository.search(db, 'rain')).toHaveLength(1)
    scenarioRepository.remove(db, scenario.id)
    expect(scenarioRepository.getById(db, scenario.id)).toBeNull()
  })

  it('updates NPCs atomically and reports index input errors with the valid range', () => {
    // Given
    const scenario = createVaultScenario({
      name: 'Camp',
      description: null,
      settingSeed: 'A campfire burns.',
      npcs: [],
      primaryCharacterName: '',
      firstMessage: null,
      alternateGreetings: [],
      tags: [],
      favorite: false,
      source: 'mcp',
      originalFilename: null,
      metadata: null,
    })
    scenarioRepository.insert(db, scenario)

    // When
    appendNpc(db, scenario.id, npc('Ari'))
    appendNpc(db, scenario.id, npc('Bea'))
    updateNpc(db, scenario.id, { index: 1, npc: npc('Cy') })
    removeNpc(db, scenario.id, 0)

    // Then
    const stored = db
      .prepare('SELECT npcs FROM scenario_vault WHERE id = ?')
      .pluck()
      .get(scenario.id)
    expect(JSON.parse(String(stored))).toEqual([npc('Cy')])
    const updateOutOfRange = (): void => updateNpc(db, scenario.id, { index: 1, npc: npc('Dia') })
    expect(updateOutOfRange).toThrow(ToolInputError)
    expect(updateOutOfRange).toThrow(/index.*0-0/i)
  })

  it('merges selected lorebook entries without shifting the intervening entry', () => {
    // Given
    const lorebook = createVaultLorebook({
      name: 'Atlas',
      description: null,
      entries: [
        entry('Zero', 'zero'),
        entry('One', 'one'),
        entry('Two', 'two'),
        entry('Three', 'three'),
      ],
      tags: [],
      favorite: false,
      source: 'manual',
      originalFilename: null,
      originalStoryId: null,
      metadata: null,
    })
    lorebookRepository.insert(db, lorebook)

    // When
    mergeEntries(db, lorebook.id, { indices: [0, 2], entry: entry('Merged', 'merged content') })

    // Then
    const result = lorebookRepository.getById(db, lorebook.id)
    expect(result?.entries).toEqual([
      entry('Merged', 'merged content'),
      entry('One', 'one'),
      entry('Three', 'three'),
    ])
    const malformedMerge = (): void =>
      mergeEntries(db, lorebook.id, { indices: [0], entry: entry('Nope', 'nope') })
    expect(malformedMerge).toThrow(ToolInputError)
  })

  it('merges reversed indices at their lowest entry position', () => {
    // Given
    const lorebook = createVaultLorebook({
      name: 'Reversed merge',
      description: null,
      entries: [entry('A', 'a'), entry('B', 'b'), entry('C', 'c'), entry('D', 'd')],
      tags: [],
      favorite: false,
      source: 'manual',
      originalFilename: null,
      originalStoryId: null,
      metadata: null,
    })
    lorebookRepository.insert(db, lorebook)

    // When
    mergeEntries(db, lorebook.id, { indices: [2, 0], entry: entry('M', 'merged') })

    // Then
    expect(lorebookRepository.getById(db, lorebook.id)?.entries).toEqual([
      entry('M', 'merged'),
      entry('B', 'b'),
      entry('D', 'd'),
    ])
  })

  it('preserves every interleaved NPC append across two immediate transactions', async () => {
    // Given
    const db2 = openDb({ dbPath: fixture.dbPath })
    const scenario = createVaultScenario({
      name: 'Concurrent camp',
      description: null,
      settingSeed: 'A campfire burns.',
      npcs: [],
      primaryCharacterName: '',
      firstMessage: null,
      alternateGreetings: [],
      tags: [],
      favorite: false,
      source: 'mcp',
      originalFilename: null,
      metadata: null,
    })
    scenarioRepository.insert(db, scenario)

    // When: immediate avoids a deferred read-to-write lock upgrade (SQLITE_BUSY).
    const handles = [db, db2, db, db2, db] as const
    const appends = handles.map((handle, index) =>
      Promise.resolve().then(() =>
        withNpcs(handle, scenario.id, (npcs) => npcs.push(npc(`NPC ${index}`))),
      ),
    )
    await Promise.all(appends)

    // Then
    try {
      const stored = db
        .prepare('SELECT npcs FROM scenario_vault WHERE id = ?')
        .pluck()
        .get(scenario.id)
      expect(JSON.parse(String(stored))).toHaveLength(5)
    } finally {
      db2.close()
    }
  })

  it('ignores duplicate registry tags and assigns palette colors by input order', () => {
    // Given / When
    ensureTagRegistry(db, ['x', 'y'], 'character')
    ensureTagRegistry(db, ['x', 'y'], 'character')

    // Then
    const tags = db
      .prepare<
        [string],
        { readonly name: string; readonly color: string }
      >('SELECT name, color FROM vault_tags WHERE type = ? ORDER BY name ASC')
      .all('character')
    expect(tags).toEqual([
      { name: 'x', color: TAG_PALETTE[0] },
      { name: 'y', color: TAG_PALETTE[1] },
    ])
    expect(tags[0]?.color).not.toBe(tags[1]?.color)
  })

  it('surfaces corrupted stored JSON as a vault data error', () => {
    // Given
    const lorebook = createVaultLorebook({
      name: 'Corruptible',
      description: null,
      entries: [],
      tags: [],
      favorite: false,
      source: 'manual',
      originalFilename: null,
      originalStoryId: null,
      metadata: null,
    })
    lorebookRepository.insert(db, lorebook)
    db.prepare('UPDATE lorebook_vault SET entries = ? WHERE id = ?').run('{broken', lorebook.id)

    // When
    const read = (): unknown => lorebookRepository.getById(db, lorebook.id)

    // Then
    expect(read).toThrow(VaultDataError)
    expect(read).toThrow(/Corruptible|entries/i)
  })
})
