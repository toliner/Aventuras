import { beforeEach, describe, expect, it, vi } from 'vitest'

const databaseBoundary = vi.hoisted(() => ({
  getPackTemplate: vi.fn(),
}))

vi.mock('#lib/log.ts', () => ({ createLogger: () => vi.fn() }))
vi.mock('#lib/stores/settings.svelte.ts', () => ({ settings: {} }))
vi.mock('#lib/services/database.ts', () => ({ database: databaseBoundary }))
vi.mock('#lib/services/ai/utils/TranslationService.ts', () => ({
  TranslationService: { shouldTranslate: vi.fn() },
}))

import { TranslationService } from '#lib/services/ai/utils/TranslationService.ts'
import {
  ActionChoicesRefreshService,
  type ActionChoicesRefreshDependencies,
  type ActionChoicesRefreshInput,
} from './ActionChoicesRefreshService'
import { buildDirectionGuidanceBlock } from '#lib/services/ai/generation/ActionChoicesService.ts'
import { templateEngine } from '#lib/services/templates/engine.ts'
import { PROMPT_TEMPLATES } from '#lib/services/prompts/templates/index.ts'
import type { PromptContext } from './phases/PostGenerationPhase'
import type { Character, StoryEntry, TranslationSettings } from '#lib/types/index.ts'
import type { ActionChoice } from '#lib/services/ai/sdk/schemas/index.ts'

const basePromptContext: PromptContext = {
  mode: 'adventure',
  pov: 'second',
  tense: 'present',
  protagonistName: 'Ayla',
}

const noTranslation: TranslationSettings = {
  enabled: false,
  sourceLanguage: 'auto',
  targetLanguage: 'ja',
  translateUserInput: false,
  translateNarration: false,
  translateWorldState: false,
}

function makeEntry(
  type: 'user_action' | 'narration',
  content: string,
  position: number,
): StoryEntry {
  return {
    id: `${type}-${position}`,
    storyId: 'story-1',
    type,
    content,
    parentId: null,
    position,
    createdAt: Date.now(),
    metadata: null,
    branchId: null,
  }
}

function makeCharacter(name: string): Character {
  return {
    id: name,
    storyId: 'story-1',
    name,
    description: null,
    relationship: 'self',
    traits: [],
    visualDescriptors: {},
    portrait: null,
    status: 'active',
    metadata: null,
    branchId: null,
  }
}

function makeInput(overrides: Partial<ActionChoicesRefreshInput> = {}): ActionChoicesRefreshInput {
  return {
    storyId: 'story-1',
    entries: [
      makeEntry('narration', 'The door creaks open.', 0),
      makeEntry('user_action', 'I step inside.', 1),
      makeEntry('narration', 'Torchlight flickers ahead.', 2),
    ],
    worldState: { characters: [makeCharacter('Ayla')], locations: [], items: [], storyBeats: [] },
    lorebookEntries: [],
    promptContext: basePromptContext,
    translationSettings: noTranslation,
    ...overrides,
  }
}

const baseChoices: ActionChoice[] = [
  { text: 'Draw your sword', type: 'action' },
  { text: 'Ask who is there', type: 'dialogue' },
]

function makeService(resultChoices: ActionChoice[] = baseChoices) {
  const generateActionChoices = vi.fn<ActionChoicesRefreshDependencies['generateActionChoices']>(
    async () => ({ choices: resultChoices }),
  )
  const translateActionChoices = vi.fn<ActionChoicesRefreshDependencies['translateActionChoices']>(
    async (choices) => ({ items: choices.map((c) => ({ ...c, text: `${c.text} (translated)` })) }),
  )
  const service = new ActionChoicesRefreshService({
    generateActionChoices,
    translateActionChoices,
  })
  return { service, generateActionChoices, translateActionChoices }
}

beforeEach(() => {
  vi.mocked(TranslationService.shouldTranslate).mockReturnValue(false)
})

describe('ActionChoicesRefreshService', () => {
  describe('Given adventure mode with narrations, when refreshing with direction guidance', () => {
    it('generates from the latest narration and forwards the direction to the generator', async () => {
      const { service, generateActionChoices } = makeService()
      const input = makeInput({ directionGuidance: 'lean towards stealth' })

      const result = await service.refresh(input)

      expect(generateActionChoices).toHaveBeenCalledTimes(1)
      const [entries, worldState, narrativeResponse, , promptContext, pov, storyId, , direction] =
        generateActionChoices.mock.calls[0]
      expect(entries).toBe(input.entries)
      expect(worldState).toBe(input.worldState)
      expect(narrativeResponse).toBe('Torchlight flickers ahead.')
      expect(promptContext).toBe(input.promptContext)
      expect(pov).toBe('second')
      expect(storyId).toBe('story-1')
      expect(direction).toBe('lean towards stealth')
      expect(result).toEqual({ choices: baseChoices, translated: false })
    })

    it('passes undefined direction when none was provided', async () => {
      const { service, generateActionChoices } = makeService()

      await service.refresh(makeInput())

      expect(generateActionChoices.mock.calls[0][8]).toBeUndefined()
    })
  })

  describe('Given a non-adventure story mode, when refreshing', () => {
    it('returns no choices without calling the generator', async () => {
      const { service, generateActionChoices } = makeService()
      const input = makeInput({
        promptContext: { ...basePromptContext, mode: 'creative-writing' },
      })

      const result = await service.refresh(input)

      expect(generateActionChoices).not.toHaveBeenCalled()
      expect(result).toEqual({ choices: [], translated: false })
    })
  })

  describe('Given entries without any narration, when refreshing', () => {
    it('returns no choices without calling the generator', async () => {
      const { service, generateActionChoices } = makeService()
      const input = makeInput({ entries: [makeEntry('user_action', 'I wait.', 0)] })

      const result = await service.refresh(input)

      expect(generateActionChoices).not.toHaveBeenCalled()
      expect(result).toEqual({ choices: [], translated: false })
    })
  })

  describe('Given translation is enabled, when refreshing', () => {
    it('returns translated choices', async () => {
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      const { service, translateActionChoices } = makeService()

      const result = await service.refresh(makeInput())

      expect(translateActionChoices).toHaveBeenCalledWith(baseChoices, 'ja', 'story-1')
      expect(result.translated).toBe(true)
      expect(result.choices.every((c) => c.text.endsWith('(translated)'))).toBe(true)
    })

    it('falls back to the untranslated choices when translation fails', async () => {
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      const translateActionChoices = vi.fn(async () => {
        throw new Error('translation unavailable')
      })
      const service = new ActionChoicesRefreshService({
        generateActionChoices: vi.fn(async () => ({ choices: baseChoices })),
        translateActionChoices,
      })

      const result = await service.refresh(makeInput())

      expect(result).toEqual({ choices: baseChoices, translated: false })
    })

    it('returns untranslated choices when the translator reports a failure', async () => {
      vi.mocked(TranslationService.shouldTranslate).mockReturnValue(true)
      const { service, translateActionChoices } = makeService()
      translateActionChoices.mockResolvedValue({ items: baseChoices, failure: 'provider down' })

      const result = await service.refresh(makeInput())

      expect(result).toEqual({ choices: baseChoices, translated: false })
    })
  })
})

describe('buildDirectionGuidanceBlock', () => {
  it('returns an empty block for missing or whitespace-only guidance', () => {
    expect(buildDirectionGuidanceBlock(undefined)).toBe('')
    expect(buildDirectionGuidanceBlock(null)).toBe('')
    expect(buildDirectionGuidanceBlock('')).toBe('')
    expect(buildDirectionGuidanceBlock('   ')).toBe('')
  })

  it('wraps the guidance in a Player Direction prompt section', () => {
    const block = buildDirectionGuidanceBlock('  be more aggressive  ')
    expect(block).toContain('## Player Direction')
    expect(block).toContain('"be more aggressive"')
  })
})

describe('action-choices template', () => {
  const template = PROMPT_TEMPLATES.find((t) => t.id === 'action-choices')

  const baseVariables = {
    protagonistName: 'Ayla',
    narrativeResponse: 'Torchlight flickers ahead.',
    recentContext: '',
    currentLocation: 'Dungeon',
    npcsPresent: 'None',
    inventory: 'None',
    activeQuests: 'None',
    lorebookContext: '',
    styleGuidance: '',
    povInstruction: '',
    lengthInstruction: '',
  }

  it('renders the direction block when guidance is provided', () => {
    const rendered = templateEngine.render(template!.userContent!, {
      ...baseVariables,
      directionGuidance: buildDirectionGuidanceBlock('be more aggressive'),
    })

    expect(rendered).toContain('## Player Direction')
    expect(rendered).toContain('"be more aggressive"')
    expect(rendered).not.toContain('{{')
  })

  it('renders cleanly without a direction section when no guidance is provided', () => {
    const rendered = templateEngine.render(template!.userContent!, {
      ...baseVariables,
      directionGuidance: buildDirectionGuidanceBlock(),
    })

    expect(rendered).not.toContain('## Player Direction')
    expect(rendered).not.toContain('{{')
  })
})
