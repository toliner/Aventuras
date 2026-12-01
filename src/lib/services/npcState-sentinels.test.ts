import { describe, expect, it, vi } from 'vitest'
import type { Chapter, StoryEntry } from '#lib/types/index.ts'
import { generatePlainText, generateStructured } from '#lib/services/ai/sdk/generate.ts'
import { SENTINEL_CONTENT } from '#lib/utils/sentinelActions.ts'

vi.mock('#lib/stores/settings.svelte.ts', () => ({
  settings: { getServicePresetId: () => 'test-preset' },
}))
vi.mock('#lib/stores/debug.svelte.ts', () => ({ debug: {} }))
vi.mock('#lib/services/database.ts', () => ({ database: {} }))
vi.mock('#lib/services/ai/index.ts', async () => ({
  planCharacterResponse: (await import('./ai/generation/classifierCharacters'))
    .planCharacterResponse,
}))
vi.mock('#lib/log.ts', () => ({ createLogger: () => vi.fn() }))
vi.mock('#lib/utils/inlineImageParser.ts', () => ({ stripPicTags: (content: string) => content }))
vi.mock('#lib/services/templates/engine.ts', () => ({ templateEngine: { render: vi.fn() } }))
vi.mock('#lib/services/context/index.ts', () => ({
  ContextBuilder: class {
    private readonly variables: Record<string, unknown> = {}

    static async forPack(): Promise<InstanceType<typeof this>> {
      return new this()
    }

    add(data: Record<string, unknown>): this {
      Object.assign(this.variables, data)
      return this
    }

    async render(): Promise<{ system: string; user: string }> {
      return { system: 'test-system', user: JSON.stringify(this.variables) }
    }
  },
}))
vi.mock('#lib/services/ai/sdk/generate.ts', () => ({
  generateNarrative: vi.fn(),
  generatePlainText: vi.fn(async () => 'timeline answer'),
  generateStructured: vi.fn(),
  streamNarrative: vi.fn(),
}))

import { NarrativeService } from './ai/generation/NarrativeService'
import { MemoryService } from './ai/generation/MemoryService'
import { TimelineFillService } from './ai/retrieval/TimelineFillService'
import { GenerationPipeline, type PipelineConfig } from './generation/GenerationPipeline'
import type { GenerationContext } from './generation/types'

const NARRATIVE_RESULT = 'The rain starts falling over the harbor.'

function makeEntry(
  type: StoryEntry['type'],
  content: string,
  actionType?: NonNullable<StoryEntry['metadata']>['actionType'],
): StoryEntry {
  return {
    id: `${type}-${content}`,
    storyId: 'story-1',
    type,
    content,
    parentId: null,
    position: 0,
    createdAt: 0,
    metadata: actionType ? { actionType } : null,
    branchId: null,
  }
}

function makeSentinelEntries(): StoryEntry[] {
  return [
    ...Object.entries(SENTINEL_CONTENT).map(([kind, content]) =>
      makeEntry('user_action', content, kind as NonNullable<StoryEntry['metadata']>['actionType']),
    ),
    makeEntry('narration', NARRATIVE_RESULT),
  ]
}

function expectNoSentinelContent(output: string): void {
  for (const sentinelContent of Object.values(SENTINEL_CONTENT)) {
    expect(output).not.toContain(sentinelContent)
  }
  expect(output).toContain(NARRATIVE_RESULT)
}

function makeChapter(): Chapter {
  return {
    id: 'chapter-1',
    storyId: 'story-1',
    number: 1,
    title: 'Harbor',
    startEntryId: 'entry-1',
    endEntryId: 'entry-2',
    entryCount: 2,
    summary: 'A summary of the harbor.',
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

describe('sentinel entry LLM serialization', () => {
  it('uses the world-resolution footer when the last action is a continue sentinel', () => {
    const builder = new NarrativeService()
    const prompt = builder['buildUserPrompt'](
      [makeEntry('user_action', SENTINEL_CONTENT.continue, 'continue')],
      'adventure',
    )

    expect(prompt).toBe('## The player takes no action this beat (continue).\n\nResolve the world:')
  })

  it('keeps the normal-action footer byte-identical and preserves natural history content', () => {
    const builder = new NarrativeService()
    const prompt = builder['buildUserPrompt'](
      [
        makeEntry('user_action', SENTINEL_CONTENT.wait, 'wait'),
        makeEntry('narration', NARRATIVE_RESULT),
        makeEntry('user_action', 'Open the lighthouse door.', 'do'),
      ],
      'adventure',
    )

    expect(prompt).toBe(
      `## Recent Story:\n[ACTION] ${SENTINEL_CONTENT.wait}\n\n[NARRATIVE]\n${NARRATIVE_RESULT}\n\n## Current Action:\nOpen the lighthouse door.\n\nContinue the narrative:`,
    )
  })

  it('excludes sentinel entries from chapter-summarization and chapter-analysis prompts', async () => {
    const entries = makeSentinelEntries()
    const memory = new MemoryService('memory')
    const structured = vi.mocked(generateStructured)
    structured.mockClear()
    structured.mockResolvedValueOnce({
      summary: 'summary',
      title: 'title',
      keywords: [],
    })

    await memory.summarizeChapter('story-1', entries)
    expectNoSentinelContent(structured.mock.calls[0][0].prompt)

    structured.mockResolvedValueOnce({
      shouldCreateChapter: false,
      optimalEndIndex: 0,
      reason: 'not yet',
      suggestedTitle: null,
      keywords: [],
    })
    await memory.analyzeForChapter('story-1', entries, 0, 0)
    expectNoSentinelContent(structured.mock.calls[1][0].prompt)
  })

  it('excludes sentinel entries from retrieved chapter context while retaining narration', () => {
    const memory = new MemoryService('memory')
    const output = memory.buildRetrievedContextBlock(
      [makeChapter()],
      { shouldRetrieve: true, relevantChapterIds: ['chapter-1'] },
      () => makeSentinelEntries(),
    )

    expectNoSentinelContent(output)
  })

  it('excludes sentinel entries from timeline query and answer prompts', async () => {
    const entries = makeSentinelEntries()
    const chapter = makeChapter()
    const timeline = new TimelineFillService('timelineFill')
    const structured = vi.mocked(generateStructured)
    structured.mockClear()
    structured.mockResolvedValueOnce({ queries: [] })

    await timeline.generateQueries('story-1', entries, [chapter])
    expectNoSentinelContent(structured.mock.calls[0][0].prompt)

    const plainText = vi.mocked(generatePlainText)
    plainText.mockClear()
    await timeline.answerQuestion('story-1', 'What changed?', [chapter], undefined, () => entries)
    expect(plainText).toHaveBeenCalledTimes(1)
    expectNoSentinelContent(plainText.mock.calls[0][0].prompt)
  })

  it('excludes sentinel entries from image-generation chat history while retaining narration', () => {
    const previousAction = makeEntry('user_action', 'Open the lighthouse door.', 'do')
    const wait = {
      ...makeEntry('user_action', SENTINEL_CONTENT.wait, 'wait'),
      id: 'current-action',
    }
    const entries = [previousAction, ...makeSentinelEntries(), wait]
    const context: GenerationContext = {
      story: {
        id: 'story-1',
        title: 'Harbor',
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
      },
      visibleEntries: entries,
      allEntries: entries,
      worldState: {
        characters: [],
        locations: [],
        items: [],
        storyBeats: [],
        chapters: [],
        lorebookEntries: [],
        memoryConfig: {
          tokenThreshold: 16_000,
          chapterBuffer: 10,
          autoSummarize: false,
          enableRetrieval: false,
          maxChaptersPerRetrieval: 1,
        },
      },
      userAction: { entryId: wait.id, content: wait.content, rawInput: wait.content },
    }
    const config: PipelineConfig = {
      rawInput: wait.content,
      actionType: 'wait',
      wasRawActionChoice: false,
      memoryRetrievalEnabled: false,
      storyMode: 'adventure',
      pov: 'second',
      tense: 'present',
      styleReview: null,
      translationSettings: {
        enabled: false,
        sourceLanguage: 'en',
        targetLanguage: 'en',
        translateNarration: false,
        translateUserInput: false,
        translateWorldState: false,
      },
      imageSettings: { imageGenerationMode: 'agentic' },
      promptContext: {
        mode: 'adventure',
        pov: 'second',
        tense: 'present',
        protagonistName: 'Ari',
      },
      disableSuggestions: true,
      activeThreads: [],
    }
    const input = GenerationPipeline.prototype['buildImageInput'](
      context,
      config,
      'Waves break against the pier.',
      null,
      { translated: false, translatedContent: null, targetLanguage: null },
    )

    const chatHistory = input.chatHistory ?? ''
    expectNoSentinelContent(chatHistory)
    expect(chatHistory).toContain('USER:\nOpen the lighthouse door.')
    expect(input.userAction).toBe('')
  })
})
