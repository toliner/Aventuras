import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Character, Chapter, Story, StoryEntry, TimeTracker } from '#lib/types/index.ts'
import type { ClassificationResult } from '#lib/services/ai/sdk/schemas/classifier.ts'
import { classificationResultSchema } from '#lib/services/ai/sdk/schemas/classifier.ts'
import {
  ChapterBatchService,
  type ChapterBatchCallbacks,
  type ChapterBatchInput,
  type ChapterBatchServiceDependencies,
} from '#lib/services/generation/ChapterBatchService.ts'

const fakeDatabase = vi.hoisted(() => ({
  updateCharacter: vi.fn(async () => {}),
}))

vi.mock('#lib/services/database.ts', () => ({ database: fakeDatabase }))
vi.mock('#lib/stores/settings.svelte.ts', () => ({
  settings: { experimentalFeatures: { lightweightBranches: false, stateTracking: false } },
}))
vi.mock('#lib/stores/ui.svelte.ts', () => ({ ui: { showToast: vi.fn() } }))
vi.mock('#lib/services/grammar.ts', () => ({ grammarService: { clearEntityWords: vi.fn() } }))
vi.mock('#lib/services/ai/index.ts', async () => ({
  aiService: {},
  planCharacterResponse: (await import('../services/ai/generation/classifierCharacters'))
    .planCharacterResponse,
}))
vi.mock('#lib/services/generation/index.ts', async () => ({
  resolveCharacterPresence: (await import('../services/generation/characterPresence'))
    .resolveCharacterPresence,
  CHARACTER_TEXT_FIELDS: (await import('../services/generation/WorldStateTranslationService'))
    .CHARACTER_TEXT_FIELDS,
}))
vi.mock('#lib/services/rollbackService.ts', () => ({ rollbackService: {} }))
vi.mock('#lib/services/lorebookImportExport/index.ts', () => ({ LorebookImportExport: {} }))
vi.mock('#lib/services/tokenizer.ts', () => ({ countTokens: () => 0 }))
vi.mock('#lib/services/ai/sdk/schemas/runtime-variables.ts', () => ({
  extractInlineCustomVars: () => ({}),
}))
vi.mock('#lib/services/events.ts', () => ({
  eventBus: {},
  emitStoryLoaded: vi.fn(),
  emitModeChanged: vi.fn(),
  emitStateUpdated: vi.fn(),
  emitChapterCreated: vi.fn(),
}))
vi.mock('#lib/log.ts', () => ({ createLogger: () => vi.fn() }))

import { story } from './story.svelte'

function makeStory(): Story {
  return {
    id: 'story-1',
    title: 'State test',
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

function makeCharacter(npcState: Character['npcState'] = null): Character {
  return {
    id: 'iris-1',
    storyId: 'story-1',
    name: 'Iris',
    description: null,
    relationship: 'ally',
    traits: [],
    visualDescriptors: {},
    portrait: null,
    status: 'active',
    metadata: null,
    branchId: null,
    npcState,
  }
}

function makeResult(
  characterUpdates: ClassificationResult['entryUpdates']['characterUpdates'] = [],
  newCharacters: ClassificationResult['entryUpdates']['newCharacters'] = [],
): ClassificationResult {
  return classificationResultSchema.parse({
    entryUpdates: {
      characterUpdates,
      locationUpdates: [],
      itemUpdates: [],
      storyBeatUpdates: [],
      newCharacters,
      newLocations: [],
      newItems: [],
      newStoryBeats: [],
    },
    scene: { presentCharacterNames: [], timeProgression: 'none' },
  })
}

function makeNarration(content: string): StoryEntry {
  return {
    id: `entry-${content}`,
    storyId: 'story-1',
    type: 'narration',
    content,
    parentId: null,
    position: 0,
    createdAt: 0,
    metadata: { tokenCount: 1_000 },
    branchId: null,
  }
}

function makeChapter(): Chapter {
  return {
    id: 'chapter-1',
    storyId: 'story-1',
    number: 1,
    title: null,
    startEntryId: 'entry-1',
    endEntryId: 'entry-1',
    entryCount: 1,
    summary: 'A chapter summary',
    startTime: null,
    endTime: null,
    keywords: [],
    characters: [],
    locations: [],
    plotThreads: [],
    emotionalTone: null,
    branchId: null,
    createdAt: 0,
  }
}

function makeBatchInput(entries: StoryEntry[]): ChapterBatchInput {
  return {
    entries,
    startIndex: 0,
    tokenThreshold: 1_000,
    chapterBuffer: 0,
    includeLorebook: false,
    includeTimeline: false,
    includeClassification: true,
    storyId: 'story-1',
    currentBranchId: null,
    getLorebookEntries: () => [],
    mode: 'adventure',
    pov: 'second',
    tense: 'present',
  }
}

function makeBatchCallbacks(): ChapterBatchCallbacks {
  return {
    isCancelled: () => false,
    onChapterProgress: vi.fn(),
    loreCallbacks: { onSaveSession: vi.fn(async () => {}) },
  }
}

function makeBatchDependencies(
  entries: StoryEntry[],
  classification: ClassificationResult,
  applied: ClassificationResult[],
): ChapterBatchServiceDependencies {
  const initialTime: TimeTracker = { years: 0, days: 0, hours: 0, minutes: 0 }
  return {
    buildAndSaveChapter: vi.fn(async () => makeChapter()),
    runLoreManagement: vi.fn(async () => ({ changes: [], summary: '', sessionId: 'session-1' })),
    estimateChapterTimeline: vi.fn(async () => initialTime),
    getTimeTracker: vi.fn(() => initialTime),
    setTimeTracker: vi.fn(async () => {}),
    updateChapterTimes: vi.fn(async () => {}),
    getChapterEntries: vi.fn(() => entries),
    classifyChapter: vi.fn(async () => classification),
    applyClassificationResult: vi.fn(async (result: ClassificationResult) => {
      applied.push(result)
    }),
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(1_700_000_000_000)
  fakeDatabase.updateCharacter.mockReset()
  fakeDatabase.updateCharacter.mockResolvedValue(undefined)
  story.currentStory = makeStory()
  story.characters = []
})

afterEach(() => vi.useRealTimers())

describe('StoryStore classifier npc_state handling', () => {
  it('persists an innerState-only classifier delta', async () => {
    story.characters = [makeCharacter()]

    await story.applyClassificationResult(
      makeResult([{ name: 'Iris', changes: { innerState: { goal: 'Find the archive' } } }]),
    )

    expect(fakeDatabase.updateCharacter).toHaveBeenCalledWith('iris-1', {
      npcState: { goal: 'Find the archive', updatedAt: 1_700_000_000_000 },
    })
    expect(story.characters[0].npcState).toEqual({
      goal: 'Find the archive',
      updatedAt: 1_700_000_000_000,
    })
  })

  it('merges an emotion-only delta without discarding the prior goal', async () => {
    story.characters = [makeCharacter()]

    await story.applyClassificationResult(
      makeResult([{ name: 'Iris', changes: { innerState: { goal: 'Protect the archive' } } }]),
    )
    vi.setSystemTime(1_700_000_000_100)
    await story.applyClassificationResult(
      makeResult([{ name: 'Iris', changes: { innerState: { emotion: 'determined' } } }]),
    )

    expect(story.characters[0].npcState).toEqual({
      goal: 'Protect the archive',
      emotion: 'determined',
      updatedAt: 1_700_000_000_100,
    })
  })
})

describe('ChapterBatchService classifier safeguards', () => {
  it('strips classifier innerState before batch results reach the store', async () => {
    const entries = [makeNarration('A live scene')]
    const applied: ClassificationResult[] = []
    const classification = makeResult(
      [{ name: 'Iris', changes: { innerState: { goal: 'Wait for nightfall' } } }],
      [{ name: 'Nolan', innerState: { emotion: 'wary' } }],
    )
    const service = new ChapterBatchService(makeBatchDependencies(entries, classification, applied))

    await service.run(makeBatchInput(entries), makeBatchCallbacks())

    expect(applied[0].entryUpdates.characterUpdates[0].changes).toEqual({})
    expect(applied[0].entryUpdates.newCharacters[0]).toEqual({ name: 'Nolan' })
  })

  it('excludes sentinel actions from batch classifier input', async () => {
    const sentinel: StoryEntry = {
      ...makeNarration('Wait and observe.'),
      id: 'sentinel-1',
      type: 'user_action',
      metadata: { tokenCount: 1_000, actionType: 'wait' },
    }
    const narration = makeNarration('The lantern flickered after the wait.')
    const entries = [sentinel, narration]
    const applied: ClassificationResult[] = []
    const classification = makeResult()
    const dependencies = makeBatchDependencies(entries, classification, applied)
    const service = new ChapterBatchService(dependencies)

    await service.run(makeBatchInput(entries), makeBatchCallbacks())

    const content = vi.mocked(dependencies.classifyChapter).mock.calls[0][0]
    expect(content).toContain('The lantern flickered after the wait.')
    expect(content).not.toContain('Wait and observe.')
  })
})
