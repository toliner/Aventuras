import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import type { Chapter, StoryEntry } from '$lib/types'
import { SENTINEL_CONTENT, isSentinelAction } from '$lib/utils/sentinelActions'

const contextBoundary = vi.hoisted(() => ({
  prompts: [] as string[],
}))

const generationBoundary = vi.hoisted(() => ({
  plainTextPrompts: [] as string[],
}))

vi.mock('$lib/stores/settings.svelte', () => ({
  settings: { getServicePresetId: () => 'test-preset' },
}))
vi.mock('$lib/stores/debug.svelte', () => ({ debug: {} }))
vi.mock('$lib/services/database', () => ({ database: {} }))
vi.mock('$lib/log', () => ({ createLogger: () => vi.fn() }))
vi.mock('$lib/utils/inlineImageParser', () => ({ stripPicTags: (content: string) => content }))
vi.mock('$lib/services/templates/engine', () => ({ templateEngine: { render: vi.fn() } }))
vi.mock('$lib/services/context', () => ({
  ContextBuilder: class {
    private readonly variables: Record<string, unknown> = {}

    add(data: Record<string, unknown>): this {
      Object.assign(this.variables, data)
      return this
    }

    async render(): Promise<{ system: string; user: string }> {
      const user = JSON.stringify(this.variables)
      contextBoundary.prompts.push(user)
      return { system: 'test-system', user }
    }
  },
}))
vi.mock('$lib/services/ai/sdk/generate', () => ({
  generateNarrative: vi.fn(),
  generatePlainText: vi.fn(async (request: { prompt: string }) => {
    generationBoundary.plainTextPrompts.push(request.prompt)
    return 'timeline answer'
  }),
  generateStructured: vi.fn(),
  streamNarrative: vi.fn(),
}))

import { NarrativeService } from './ai/generation/NarrativeService'
import { MemoryService } from './ai/generation/MemoryService'
import { TimelineFillService } from './ai/retrieval/TimelineFillService'

type UserPromptBuilder = {
  buildUserPrompt: (
    entries: StoryEntry[],
    mode: 'adventure' | 'creative-writing',
    inlineImageMode?: boolean,
  ) => string
}

type GeneratedService = {
  generate: (
    schema: unknown,
    system: string,
    prompt: string,
    templateId: string,
  ) => Promise<unknown>
}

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

function promptFromGeneratedService(
  service: GeneratedService,
  result: unknown,
): () => string {
  let prompt = ''
  service.generate = async (_schema, _system, generatedPrompt, _templateId) => {
    prompt = generatedPrompt
    return result
  }
  return () => prompt
}

function imageGenerationChatHistory(entries: StoryEntry[]): string {
  const actionInputSource = readFileSync(
    new URL('../components/story/ActionInput.svelte', import.meta.url),
    'utf8',
  )
  const declaration = 'const imageGenChatHistory = story.visibleEntries'
  const start = actionInputSource.indexOf(declaration)
  const end = actionInputSource.indexOf('\n\n            lastImageGenContext =', start)
  if (start < 0 || end < 0) {
    throw new Error('Image generation chat-history serialization block was not found')
  }

  const chain = actionInputSource.slice(start + declaration.length, end)
  const output = Function(
    'story',
    'isSentinelAction',
    `"use strict"; return story.visibleEntries${chain}`,
  )({ visibleEntries: entries }, isSentinelAction)
  if (typeof output !== 'string') {
    throw new TypeError('Image generation chat-history serialization did not return a string')
  }
  return output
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
    const builder = new NarrativeService() as unknown as UserPromptBuilder
    const prompt = builder.buildUserPrompt(
      [makeEntry('user_action', SENTINEL_CONTENT.continue, 'continue')],
      'adventure',
    )

    expect(prompt).toBe('## The player takes no action this beat (continue).\n\nResolve the world:')
  })

  it('keeps the normal-action footer byte-identical and preserves natural history content', () => {
    const builder = new NarrativeService() as unknown as UserPromptBuilder
    const prompt = builder.buildUserPrompt(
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
    const memory = new MemoryService('memory') as unknown as GeneratedService & MemoryService
    const summaryPrompt = promptFromGeneratedService(memory, {
      summary: 'summary',
      title: 'title',
      keywords: [],
    })

    await memory.summarizeChapter(entries)
    expectNoSentinelContent(summaryPrompt())

    const analysisPrompt = promptFromGeneratedService(memory, {
      shouldCreateChapter: false,
      optimalEndIndex: 0,
      reason: 'not yet',
      suggestedTitle: null,
      keywords: [],
    })
    await memory.analyzeForChapter(entries, 0, 0)
    expectNoSentinelContent(analysisPrompt())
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
    const timeline = new TimelineFillService('timelineFill') as unknown as GeneratedService &
      TimelineFillService
    const queryPrompt = promptFromGeneratedService(timeline, { queries: [] })

    await timeline.generateQueries(entries, [chapter])
    expectNoSentinelContent(queryPrompt())

    generationBoundary.plainTextPrompts.length = 0
    await timeline.answerQuestion('What changed?', [chapter], undefined, () => entries)
    expect(generationBoundary.plainTextPrompts).toHaveLength(1)
    expectNoSentinelContent(generationBoundary.plainTextPrompts[0])
  })

  it('excludes sentinel entries from image-generation chat history while retaining narration', () => {
    const output = imageGenerationChatHistory(makeSentinelEntries())

    expectNoSentinelContent(output)
  })
})
