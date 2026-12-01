import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Character,
  CharacterBeforeState,
  NpcInnerState,
  Story,
  StoryEntry,
  WorldStateDelta,
  WorldStateRecord,
} from '#lib/types/index.ts'
import type { ClassificationResult } from '#lib/services/ai/sdk/schemas/classifier.ts'
import { fromWorldStateDelta } from '#lib/services/stateTracking/index.ts'

const fakeDatabase = vi.hoisted(() => ({
  npcStates: new Map<string, unknown>(),
  updateCharacter: vi.fn(async (id: string, updates: { npcState?: unknown }) => {
    if ('npcState' in updates) fakeDatabase.npcStates.set(id, updates.npcState)
  }),
  updateCharacterStatement: vi.fn((id: string, updates: { npcState?: unknown }) => ({
    sql: 'updateCharacter',
    params: [id, updates],
  })),
  clearTimeTrackerStatement: vi.fn(() => ({ sql: 'clearClock', params: [] })),
  getWorldStateRecords: vi.fn(async () => []),
  worldStateRecordStatement: vi.fn((record: WorldStateRecord) => ({
    sql: 'record',
    params: [record],
  })),
  transaction: vi.fn(async (statements: { sql: string; params: unknown[] }[]) => {
    for (const { sql, params } of statements) {
      if (sql === 'updateCharacter') {
        await fakeDatabase.updateCharacter(params[0] as string, params[1] as { npcState?: unknown })
      }
    }
  }),
  deleteWorldStateSnapshotsAfter: vi.fn(async () => {}),
  cleanupNoopOverrides: vi.fn(async () => 0),
}))

vi.mock('#lib/services/database.ts', () => ({ database: fakeDatabase }))
vi.mock('#lib/stores/settings.svelte.ts', () => ({
  settings: {
    experimentalFeatures: {
      stateTracking: true,
      lightweightBranches: false,
      autoSnapshotInterval: 0,
    },
  },
}))
vi.mock('#lib/stores/ui.svelte.ts', () => ({ ui: { isGenerating: false, showToast: vi.fn() } }))
vi.mock('#lib/services/ai/index.ts', async () => ({
  aiService: {},
  planCharacterResponse: (await import('#lib/services/ai/generation/classifierCharacters.ts'))
    .planCharacterResponse,
}))
vi.mock('#lib/services/grammar.ts', () => ({ grammarService: { clearEntityWords: vi.fn() } }))
vi.mock('#lib/services/generation/index.ts', async () => ({
  ChapterBatchService: class ChapterBatchService {},
  resolveCharacterPresence: (await import('#lib/services/generation/characterPresence.ts'))
    .resolveCharacterPresence,
  CHARACTER_TEXT_FIELDS: (await import('#lib/services/generation/WorldStateTranslationService.ts'))
    .CHARACTER_TEXT_FIELDS,
}))
vi.mock('#lib/services/lorebookImportExport/index.ts', () => ({ LorebookImportExport: {} }))
vi.mock('#lib/services/tokenizer.ts', () => ({ countTokens: () => 0 }))
vi.mock('#lib/services/ai/sdk/schemas/runtime-variables.ts', () => ({
  extractInlineCustomVars: () => ({}),
}))

const { story } = await import('./story.svelte')
const { rollbackService } = await import('#lib/services/rollbackService.ts')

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

function makeStory(): Story {
  return {
    id: 'story-1',
    title: 'Rollback test',
    description: null,
    genre: null,
    templateId: null,
    mode: 'adventure',
    createdAt: 0,
    updatedAt: 0,
    settings: null,
    memoryConfig: null,
    retryState: null,
    styleReviewState: null,
    timeTracker: null,
    currentBranchId: null,
    currentBgImage: null,
  }
}

function makeCharacter(id: string, npcState: NpcInnerState | null): Character {
  return {
    id,
    storyId: 'story-1',
    name: id === 'npc-object' ? 'Iris' : 'Marek',
    description: null,
    relationship: 'ally',
    traits: ['curious'],
    visualDescriptors: {},
    portrait: null,
    status: 'active',
    metadata: null,
    branchId: null,
    npcState,
  }
}

function makeEntry(): StoryEntry {
  return {
    id: 'entry-1',
    storyId: 'story-1',
    type: 'narration',
    content: 'A classified turn',
    parentId: null,
    position: 0,
    createdAt: 0,
    metadata: null,
    branchId: null,
  }
}

function makeClassificationResult(): ClassificationResult {
  return {
    entryUpdates: {
      characterUpdates: [
        { name: 'Iris', changes: { innerState: { emotion: 'determined' } } },
        { name: 'Marek', changes: { innerState: { emotion: 'guarded' } } },
      ],
      locationUpdates: [],
      itemUpdates: [],
      storyBeatUpdates: [],
      newCharacters: [],
      newLocations: [],
      newItems: [],
      newStoryBeats: [],
    },
    scene: { presentCharacterNames: [], timeProgression: 'none' },
  }
}

function makeCharacterBeforeState(
  id: string,
  npcState: NpcInnerState | null,
): CharacterBeforeState {
  return {
    id,
    name: 'Iris',
    status: 'active',
    relationship: 'ally',
    traits: ['curious'],
    visualDescriptors: {},
    metadata: null,
    npcState,
  }
}

function makeDelta(characterBefore: CharacterBeforeState): WorldStateDelta {
  return {
    classificationResult: {},
    previousState: {
      characters: [characterBefore],
      locations: [],
      items: [],
      storyBeats: [],
      currentLocationId: null,
      timeTracker: null,
    },
    createdEntities: {
      characterIds: [],
      locationIds: [],
      itemIds: [],
      storyBeatIds: [],
    },
  }
}

async function rollbackLegacy(characterBefore: CharacterBeforeState) {
  const entry = makeEntry()
  const current = fakeDatabase.npcStates.get(characterBefore.id) as NpcInnerState
  await rollbackService.rollbackFromPosition({
    storyId: entry.storyId,
    branchId: null,
    fromPosition: entry.position,
    entries: [entry],
    state: {
      characters: [makeCharacter(characterBefore.id, current)],
      locations: [],
      items: [],
      storyBeats: [],
      lorebookEntries: [],
      timeTracker: null,
    },
    records: fromWorldStateDelta(entry, makeDelta(characterBefore)),
    keep: { manual: false, tidy: false },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  fakeDatabase.npcStates.clear()
  story.currentStory = makeStory()
  story.characters = []
  story.locations = []
  story.items = []
  story.storyBeats = []
  story.entries = []
})

describe('world-state rollback npcState coverage', () => {
  it('captures object and null npcState values before applyClassificationResult mutates characters', async () => {
    const objectState = makeNpcState()
    story.characters = [makeCharacter('npc-object', objectState), makeCharacter('npc-null', null)]
    story.entries = [makeEntry()]

    await story.applyClassificationResult(makeClassificationResult(), 'entry-1')

    expect(fakeDatabase.worldStateRecordStatement.mock.calls.map(([record]) => record)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'change',
          origin: 'classifier',
          entityId: 'npc-object',
          before: expect.objectContaining({ npcState: objectState }),
        }),
        expect.objectContaining({
          kind: 'change',
          origin: 'classifier',
          entityId: 'npc-null',
          before: expect.objectContaining({ npcState: null }),
        }),
      ]),
    )
  })

  it('restores the prior npcState object after a classified update', async () => {
    const priorState = makeNpcState()
    fakeDatabase.npcStates.set('npc-object', makeNpcState({ emotion: 'determined' }))

    await rollbackLegacy(makeCharacterBeforeState('npc-object', priorState))

    expect(fakeDatabase.npcStates.get('npc-object')).toEqual(priorState)
  })

  it('restores null npcState after a classified update', async () => {
    fakeDatabase.npcStates.set('npc-null', makeNpcState({ emotion: 'determined' }))

    await rollbackLegacy(makeCharacterBeforeState('npc-null', null))

    expect(fakeDatabase.npcStates.get('npc-null')).toBeNull()
  })

  it('leaves current npcState untouched when a pre-migration delta has no npcState key', async () => {
    const currentState = makeNpcState({ emotion: 'resolute' })
    fakeDatabase.npcStates.set('npc-legacy', currentState)
    const legacyBeforeState: CharacterBeforeState = {
      id: 'npc-legacy',
      name: 'Iris',
      status: 'active',
      relationship: 'rival',
      traits: ['curious'],
      visualDescriptors: {},
      metadata: null,
    }

    await rollbackLegacy(legacyBeforeState)

    expect(fakeDatabase.npcStates.get('npc-legacy')).toEqual(currentState)
    expect(fakeDatabase.updateCharacter).toHaveBeenCalledWith(
      'npc-legacy',
      expect.not.objectContaining({ npcState: expect.anything() }),
    )
  })
})
