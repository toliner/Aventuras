import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  Character,
  CharacterBeforeState,
  NpcInnerState,
  Story,
  StoryEntry,
  WorldStateDelta,
} from '$lib/types'
import type { ClassificationResult } from '$lib/services/ai/sdk/schemas/classifier'

const fakeDatabase = vi.hoisted(() => ({
  npcStates: new Map<string, unknown>(),
  updateCharacter: vi.fn(async (id: string, updates: { npcState?: unknown }) => {
    if ('npcState' in updates) fakeDatabase.npcStates.set(id, updates.npcState)
  }),
  updateStoryEntry: vi.fn(async () => {}),
  clearTimeTracker: vi.fn(async () => {}),
  getLocationsForBranch: vi.fn(async () => []),
  deleteWorldStateSnapshotsAfter: vi.fn(async () => {}),
  cleanupNoopOverrides: vi.fn(async () => 0),
}))

vi.mock('$lib/services/database', () => ({ database: fakeDatabase }))
vi.mock('$lib/stores/settings.svelte', () => ({
  settings: {
    experimentalFeatures: {
      stateTracking: true,
      lightweightBranches: false,
      autoSnapshotInterval: 0,
    },
  },
}))
vi.mock('$lib/stores/ui.svelte', () => ({ ui: { isGenerating: false } }))
vi.mock('$lib/services/ai', () => ({ aiService: {} }))
vi.mock('$lib/services/grammar', () => ({ grammarService: {} }))

const { story } = await import('./story.svelte')
const { rollbackService } = await import('$lib/services/rollbackService')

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

function makeEntry(worldStateDelta?: WorldStateDelta): StoryEntry {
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
    ...(worldStateDelta === undefined ? {} : { worldStateDelta }),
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

    expect(fakeDatabase.updateStoryEntry).toHaveBeenCalledWith(
      'entry-1',
      expect.objectContaining({
        worldStateDelta: expect.objectContaining({
          previousState: expect.objectContaining({
            characters: expect.arrayContaining([
              expect.objectContaining({ id: 'npc-object', npcState: objectState }),
              expect.objectContaining({ id: 'npc-null', npcState: null }),
            ]),
          }),
        }),
      }),
    )
  })

  it('restores the prior npcState object after a classified update', async () => {
    const priorState = makeNpcState()
    fakeDatabase.npcStates.set('npc-object', makeNpcState({ emotion: 'determined' }))

    await rollbackService.rollbackFromPosition(
      'story-1',
      null,
      0,
      [makeEntry(makeDelta(makeCharacterBeforeState('npc-object', priorState)))],
    )

    expect(fakeDatabase.npcStates.get('npc-object')).toEqual(priorState)
  })

  it('restores null npcState after a classified update', async () => {
    fakeDatabase.npcStates.set('npc-null', makeNpcState({ emotion: 'determined' }))

    await rollbackService.rollbackFromPosition(
      'story-1',
      null,
      0,
      [makeEntry(makeDelta(makeCharacterBeforeState('npc-null', null)))],
    )

    expect(fakeDatabase.npcStates.get('npc-null')).toBeNull()
  })

  it('leaves current npcState untouched when a pre-migration delta has no npcState key', async () => {
    const currentState = makeNpcState({ emotion: 'resolute' })
    fakeDatabase.npcStates.set('npc-legacy', currentState)
    const legacyBeforeState: CharacterBeforeState = {
      id: 'npc-legacy',
      name: 'Iris',
      status: 'active',
      relationship: 'ally',
      traits: ['curious'],
      visualDescriptors: {},
      metadata: null,
    }

    await rollbackService.rollbackFromPosition(
      'story-1',
      null,
      0,
      [makeEntry(makeDelta(legacyBeforeState))],
    )

    expect(fakeDatabase.npcStates.get('npc-legacy')).toEqual(currentState)
    expect(fakeDatabase.updateCharacter).toHaveBeenCalledWith(
      'npc-legacy',
      expect.not.objectContaining({ npcState: expect.anything() }),
    )
  })
})
