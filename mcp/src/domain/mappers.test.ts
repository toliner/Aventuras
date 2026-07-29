import { describe, expect, it, vi } from 'vitest'

import { VaultDataError } from './errors.js'
import {
  createVaultCharacter,
  createVaultLorebook,
  createVaultScenario,
  mapCharacterRow,
  mapLorebookRow,
  mapScenarioRow,
  migrateVisualDescriptors,
  toCharacterInsertRow,
  toLorebookInsertRow,
  toScenarioInsertRow,
} from './mappers.js'

describe('vault row mappers', () => {
  it('migrates legacy visual descriptor arrays without altering structured descriptors', () => {
    // Given
    const structured = { face: 'bronze', eyes: 'green' }

    // When
    const legacy = migrateVisualDescriptors(['Face: pale', 'Hair: long'])
    const unchanged = migrateVisualDescriptors(structured)
    const mixed = migrateVisualDescriptors(['Unknown: marked', 12, 'Hair: short', 'Hair: curly'])

    // Then
    expect(legacy).toEqual({ face: 'pale', hair: 'long' })
    expect(unchanged).toBe(structured)
    expect(mixed).toEqual({ distinguishing: 'marked', hair: 'short, curly' })
  })

  it('round-trips vault domain records through JSON rows at frozen timestamps', () => {
    // Given
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)

    // When
    const character = createVaultCharacter({
      name: 'Mira',
      description: 'A cartographer',
      traits: ['precise'],
      visualDescriptors: { hair: 'black' },
      portrait: null,
      tags: ['map'],
      favorite: true,
      source: 'mcp',
      originalStoryId: null,
      metadata: { origin: 'test' },
    })
    const lorebook = createVaultLorebook({
      name: 'Atlas',
      description: null,
      entries: [
        {
          name: 'Mira',
          type: 'character',
          description: 'A cartographer',
          keywords: ['mira'],
          aliases: [],
          injectionMode: 'keyword',
          priority: 1,
        },
      ],
      tags: ['map'],
      favorite: false,
      source: 'manual',
      originalFilename: null,
      originalStoryId: null,
      metadata: null,
    })
    const scenario = createVaultScenario({
      name: 'Crossroads',
      description: null,
      settingSeed: 'A road divides.',
      npcs: [],
      primaryCharacterName: '',
      firstMessage: null,
      alternateGreetings: [],
      tags: ['map'],
      favorite: false,
      source: 'mcp',
      originalFilename: null,
      metadata: null,
    })

    // Then
    expect(mapCharacterRow(toCharacterInsertRow(character))).toEqual(character)
    expect(mapLorebookRow(toLorebookInsertRow(lorebook))).toEqual(lorebook)
    expect(mapScenarioRow(toScenarioInsertRow(scenario))).toEqual(scenario)
    now.mockRestore()
  })

  it('wraps invalid JSON with the entity and corrupted column', () => {
    // Given
    const row = {
      id: 'broken-lorebook',
      name: 'Broken',
      description: null,
      entries: '{broken',
      tags: '[]',
      favorite: 0,
      source: 'import',
      original_filename: null,
      original_story_id: null,
      metadata: null,
      created_at: 1,
      updated_at: 1,
    }

    // When
    const map = (): unknown => mapLorebookRow(row)

    // Then
    expect(map).toThrow(VaultDataError)
    expect(map).toThrow(/broken-lorebook.*entries/i)
  })
})
