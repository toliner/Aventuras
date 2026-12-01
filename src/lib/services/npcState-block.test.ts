import { describe, expect, it, vi } from 'vitest'
import { ContextBuilder } from '#lib/services/context/index.ts'
import { countTokens } from '#lib/services/tokenizer.ts'
import { templateEngine } from '#lib/services/templates/engine.ts'
import type { Character, NpcInnerState, TimeTracker } from '#lib/types/index.ts'
import { storyTemplates } from '#lib/services/prompts/templates/narrative.ts'

const databaseBoundary = vi.hoisted(() => ({
  getPackTemplate: vi.fn(),
}))
const generationBoundary = vi.hoisted(() => ({
  generateNarrative: vi.fn(async () => 'generated narrative'),
  streamNarrative: vi.fn(),
}))

vi.mock('#lib/stores/settings.svelte.ts', () => ({
  settings: { getServicePresetId: () => 'test-preset' },
}))
vi.mock('#lib/stores/debug.svelte.ts', () => ({ debug: {} }))
vi.mock('#lib/services/database.ts', () => ({ database: databaseBoundary }))
vi.mock('#lib/log.ts', () => ({ createLogger: () => vi.fn() }))
vi.mock('#lib/utils/inlineImageParser.ts', () => ({ stripPicTags: (content: string) => content }))
vi.mock('#lib/services/ai/sdk/generate.ts', () => generationBoundary)

import { buildNpcStateBlock, NarrativeService } from './ai/generation/NarrativeService'

const NOW: TimeTracker = { years: 1, days: 2, hours: 3, minutes: 4 }

function makeCharacter(
  name: string,
  npcState: NpcInnerState | null = null,
  overrides: Partial<Character> = {},
): Character {
  return {
    id: name,
    storyId: 'story-1',
    name,
    description: null,
    relationship: 'ally',
    traits: [],
    visualDescriptors: {},
    portrait: null,
    status: 'active',
    metadata: null,
    branchId: null,
    npcState,
    ...overrides,
  }
}

function state(updatedAt: number, overrides: Partial<NpcInnerState> = {}): NpcInnerState {
  return {
    goal: 'Keep the harbor safe',
    emotion: 'watchful',
    plan: 'Inspect the lighthouse',
    updatedAt,
    ...overrides,
  }
}

function renderedTemplate(templateId: string): string {
  const template = storyTemplates.find((candidate) => candidate.id === templateId)
  if (!template) throw new Error(`Missing narrative template: ${templateId}`)

  const block = buildNpcStateBlock(
    [makeCharacter('Mara', state(3, { planTrigger: { kind: 'time', at: NOW } }))],
    null,
    NOW,
  )
  const context = new ContextBuilder().add({
    npcStateBlock: block,
    actionType: '',
    pov: 'third',
    tense: 'present',
    protagonistName: 'Rowan',
  })
  const output = templateEngine.render(template.content, context.getContext())
  if (output === null) throw new Error(`Could not render narrative template: ${templateId}`)
  return output
}

function configureNarrativeTemplates(): void {
  databaseBoundary.getPackTemplate.mockImplementation(
    async (_packId: string, templateId: string) => {
      const template = storyTemplates.find((candidate) => candidate.id === templateId)
      return template ? { content: template.content } : null
    },
  )
}

describe('buildNpcStateBlock', () => {
  it('marks exactly-equal time triggers due', () => {
    const block = buildNpcStateBlock(
      [makeCharacter('Mara', state(1, { planTrigger: { kind: 'time', at: NOW } }))],
      null,
      NOW,
    )

    expect(block).toContain('TRIGGER DUE — act on it now')
  })

  it('does not mark future time triggers due', () => {
    const block = buildNpcStateBlock(
      [
        makeCharacter(
          'Mara',
          state(1, { planTrigger: { kind: 'time', at: { ...NOW, minutes: NOW.minutes + 1 } } }),
        ),
      ],
      null,
      NOW,
    )

    expect(block).not.toContain('TRIGGER DUE — act on it now')
    expect(block).not.toContain('trigger imminent')
  })

  it('fills missing time fields with zero before comparing', () => {
    const block = buildNpcStateBlock(
      [makeCharacter('Mara', state(1, { planTrigger: { kind: 'time', at: { hours: 4 } } }))],
      null,
      { years: 0, days: 0, hours: 4, minutes: 0 },
    )

    expect(block).toContain('TRIGGER DUE — act on it now')
  })

  it('renders condition triggers verbatim for narrative judgment', () => {
    const block = buildNpcStateBlock(
      [
        makeCharacter(
          'Mara',
          state(1, {
            planTrigger: { kind: 'condition', condition: 'when the bell tolls at dusk' },
          }),
        ),
      ],
      null,
      NOW,
    )

    expect(block).toContain('when the bell tolls at dusk')
  })

  it('marks a next-day trigger imminent on a passive beat', () => {
    const block = buildNpcStateBlock(
      [
        makeCharacter(
          'Mara',
          state(1, { planTrigger: { kind: 'time', at: { ...NOW, days: NOW.days + 1 } } }),
        ),
      ],
      null,
      NOW,
      { imminentOnPassiveBeat: true },
    )

    expect(block).toContain('trigger imminent')
  })

  it('uses explicit scene presence and otherwise ranks active NPCs by recent state', () => {
    const characters = [
      makeCharacter('Old', state(1)),
      makeCharacter('New', state(3)),
      makeCharacter('Middle', state(2)),
    ]

    const presentBlock = buildNpcStateBlock(characters, { presentCharacterNames: ['Middle'] }, NOW)
    const fallbackBlock = buildNpcStateBlock(characters, null, NOW)

    expect(presentBlock).toContain('• Middle:')
    expect(presentBlock).not.toContain('• New:')
    expect(fallbackBlock.indexOf('• New:')).toBeLessThan(fallbackBlock.indexOf('• Middle:'))
  })

  it('keeps at most eight NPCs and drops the lowest updatedAt first', () => {
    const characters = Array.from({ length: 9 }, (_, index) =>
      makeCharacter(`NPC-${index + 1}`, state(index + 1)),
    )
    const block = buildNpcStateBlock(characters, null, NOW)

    expect(block.match(/^• /gm)).toHaveLength(8)
    expect(block).not.toContain('• NPC-1:')
    expect(block).toContain('• NPC-9:')
  })

  it('excludes the protagonist even when they have NPC state', () => {
    const block = buildNpcStateBlock(
      [makeCharacter('Rowan', state(2), { relationship: 'self' }), makeCharacter('Mara', state(1))],
      null,
      NOW,
    )

    expect(block).not.toContain('• Rowan:')
    expect(block).toContain('• Mara:')
  })

  it('truncates oversized fields and caps the total block budget', () => {
    const oversized = Array.from({ length: 12 }, (_, index) =>
      makeCharacter(
        `NPC-${index + 1}`,
        state(index, {
          goal: 'goal '.repeat(100),
          emotion: 'emotion '.repeat(100),
          plan: 'plan '.repeat(100),
          planTrigger: { kind: 'condition', condition: 'condition '.repeat(100) },
        }),
      ),
    )
    const block = buildNpcStateBlock(oversized, null, NOW)

    expect(block).toContain('…')
    expect(countTokens(block)).toBeLessThanOrEqual(400)
    for (const line of block.split('\n').filter((candidate) => candidate.startsWith('• '))) {
      expect(countTokens(line)).toBeLessThanOrEqual(60)
    }
  })

  it('returns empty for no qualifying NPCs and tolerates malformed persisted triggers', () => {
    const malformed = makeCharacter('Mara', state(1))
    Object.assign(malformed.npcState ?? {}, { planTrigger: { kind: 'time', at: null } })

    expect(buildNpcStateBlock([], null, NOW)).toBe('')
    expect(() => buildNpcStateBlock([malformed], null, NOW)).not.toThrow()
    expect(buildNpcStateBlock([malformed], null, null)).toContain('• Mara:')
  })

  it.each(['adventure', 'creative-writing'])(
    'renders the state block through the real %s template engine path',
    (templateId) => {
      expect(renderedTemplate(templateId)).toContain('[NPC CURRENT STATE]')
    },
  )

  it('adds metadata-derived action type and the state block through the narrative context pipeline', async () => {
    configureNarrativeTemplates()
    generationBoundary.generateNarrative.mockClear()

    await new NarrativeService().generate(
      [
        {
          id: 'action-1',
          storyId: 'story-1',
          type: 'user_action',
          content: 'Let the story continue.',
          parentId: null,
          position: 1,
          createdAt: 1,
          metadata: { actionType: 'continue' },
          branchId: null,
        },
      ],
      {
        characters: [makeCharacter('Mara', state(1, { planTrigger: { kind: 'time', at: NOW } }))],
        locations: [],
        items: [],
        storyBeats: [],
      },
    )

    expect(generationBoundary.generateNarrative).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('[NPC CURRENT STATE]'),
      }),
    )
    expect(generationBoundary.generateNarrative).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining('WORLD-RESOLVE TURN:'),
      }),
    )
  })
})
