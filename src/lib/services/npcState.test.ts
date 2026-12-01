import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character, NpcInnerState } from '#lib/types/index.ts'

const fakeDatabase = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  execute: vi.fn(),
  select: vi.fn(),
  close: vi.fn(),
}))

vi.mock('@tauri-apps/plugin-sql', () => ({
  default: {
    load: vi.fn(async () => ({
      execute: fakeDatabase.execute,
      select: fakeDatabase.select,
      close: fakeDatabase.close,
    })),
  },
}))

import { database } from './database'

function makeNpcState(overrides: Partial<NpcInnerState> = {}): NpcInnerState {
  return {
    goal: 'Recover the lost map',
    emotion: 'anxious',
    plan: 'Search the observatory at dusk',
    planTrigger: { kind: 'time', at: { days: 2, hours: 18 } },
    updatedAt: 1_700_000_000_000,
    ...overrides,
  }
}

function makeCharacter(npcState?: NpcInnerState): Character {
  return {
    id: 'npc-1',
    storyId: 'story-1',
    name: 'Iris',
    description: null,
    relationship: 'ally',
    traits: ['curious'],
    visualDescriptors: {},
    portrait: null,
    status: 'active',
    metadata: null,
    branchId: null,
    ...(npcState ? { npcState } : {}),
  }
}

function makeStoredCharacter(npcState: string | null): Record<string, unknown> {
  return {
    id: 'npc-1',
    story_id: 'story-1',
    name: 'Iris',
    description: null,
    relationship: 'ally',
    traits: JSON.stringify(['curious']),
    visual_descriptors: JSON.stringify({}),
    portrait: null,
    status: 'active',
    metadata: null,
    branch_id: null,
    overrides_id: null,
    deleted: 0,
    translated_name: null,
    translated_description: null,
    translated_relationship: null,
    translated_traits: null,
    translated_visual_descriptors: null,
    translation_language: null,
    npc_state: npcState,
  }
}

beforeEach(async () => {
  await database.close()
  fakeDatabase.rows.clear()
  fakeDatabase.execute.mockReset()
  fakeDatabase.select.mockReset()
  fakeDatabase.close.mockReset()

  fakeDatabase.execute.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (sql.startsWith('PRAGMA')) return

    const insertColumns = sql.match(/INSERT INTO characters \(([^)]+)\)/)
    if (insertColumns) {
      const row = Object.fromEntries(
        insertColumns[1].split(', ').map((column, index) => [column, values[index]]),
      )
      if (typeof row.id !== 'string') throw new Error('Character INSERT requires an id')
      fakeDatabase.rows.set(row.id, row)
      return
    }

    if (sql === 'UPDATE characters SET npc_state = ? WHERE id = ?') {
      const [npcState, id] = values
      if (typeof id !== 'string') throw new Error('Character UPDATE requires an id')
      const row = fakeDatabase.rows.get(id)
      if (!row) throw new Error(`Character ${id} was not inserted`)
      row.npc_state = npcState
      return
    }

    throw new Error(`Unexpected SQL: ${sql}`)
  })

  fakeDatabase.select.mockImplementation(async (sql: string, values: unknown[] = []) => {
    if (!sql.includes('FROM characters')) throw new Error(`Unexpected SQL: ${sql}`)

    const [storyId, branchId] = values
    const expectedBranchId = sql.includes('branch_id IS NULL') ? null : branchId
    return [...fakeDatabase.rows.values()].filter(
      (row) => row.story_id === storyId && row.branch_id === expectedBranchId,
    )
  })
})

afterAll(async () => {
  await database.close()
})

describe('DatabaseService npc_state persistence', () => {
  it('round-trips an npcState JSON object through addCharacter and getCharactersForBranch', async () => {
    const npcState = makeNpcState()

    await database.addCharacter(makeCharacter(npcState))
    const [character] = await database.getCharactersForBranch('story-1', null)

    expect(character.npcState).toEqual(npcState)
  })

  it('keeps an empty update silent while an npcState-only update persists', async () => {
    const npcState = makeNpcState({ emotion: 'determined' })
    const update: Partial<Character> = { npcState }
    await database.addCharacter(makeCharacter())
    const executeCountBeforeEmptyUpdate = fakeDatabase.execute.mock.calls.length

    await database.updateCharacter('npc-1', {})
    expect(fakeDatabase.execute).toHaveBeenCalledTimes(executeCountBeforeEmptyUpdate)

    await database.updateCharacter('npc-1', update)
    const [character] = await database.getCharactersForBranch('story-1', null)

    expect(character.npcState).toEqual(npcState)
  })

  it('persists npcState transitions from null to an object and back to null', async () => {
    const npcState = makeNpcState()
    const update: Partial<Character> = { npcState }
    const clear: Partial<Character> = { npcState: null }
    await database.addCharacter(makeCharacter())

    let [character] = await database.getCharactersForBranch('story-1', null)
    expect(character.npcState).toBeNull()

    await database.updateCharacter('npc-1', update)
    ;[character] = await database.getCharactersForBranch('story-1', null)
    expect(character.npcState).toEqual(npcState)

    await database.updateCharacter('npc-1', clear)
    ;[character] = await database.getCharactersForBranch('story-1', null)
    expect(character.npcState).toBeNull()
  })

  it('maps malformed npc_state JSON to null without throwing', async () => {
    fakeDatabase.rows.set('npc-1', makeStoredCharacter('{not valid JSON'))

    await expect(database.getCharactersForBranch('story-1', null)).resolves.toEqual([
      expect.objectContaining({ npcState: null }),
    ])
  })
})
