/**
 * NPC agency turn-structure — end-to-end integration proof (plan T11).
 *
 * Exercises the REAL render pipeline only:
 *   buildNpcStateBlock → ContextBuilder.add({ npcStateBlock, actionType })
 *   → templateEngine.render(storyTemplates[].content, ctx)
 *
 * Service boundaries (settings/database/log/sdk) are mocked; the template
 * engine, the ContextBuilder, and the shipped storyTemplates are NEVER mocked.
 *
 * Acceptance covered:
 *  (a) BOTH template IDs ('adventure' + 'creative-writing') rendered with a
 *      populated npcStateBlock and actionType='continue' select the WORLD-RESOLVE
 *      turn AND carry the [NPC CURRENT STATE] block.
 *  (b) actionType='do' selects the default turn-shaped branch (no WORLD-RESOLVE)
 *      while the state block is still injected in both modes.
 *  (c) A story-level customSystemPrompt that omits the new variables renders
 *      WITHOUT error and WITHOUT the block (silent degradation, engine.ts:27
 *      strictVariables:false), while one referencing {{ npcStateBlock }} receives
 *      it (registration exists in templates/variables.ts for editor autocomplete).
 */
import { describe, expect, it, vi } from 'vitest'
import { ContextBuilder } from '#lib/services/context/index.ts'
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

const WORLD_RESOLVE_MARKER = 'WORLD-RESOLVE TURN:'
const NPC_STATE_HEADER = '[NPC CURRENT STATE]'
const NOW: TimeTracker = { years: 1, days: 2, hours: 3, minutes: 4 }

function state(updatedAt: number, overrides: Partial<NpcInnerState> = {}): NpcInnerState {
  return {
    goal: 'Keep the harbor safe',
    emotion: 'watchful',
    plan: 'Inspect the lighthouse',
    updatedAt,
    ...overrides,
  }
}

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

/** A fake story cast: three active NPCs with distinct states plus the protagonist. */
function threeNpcCast(): Character[] {
  return [
    makeCharacter('Mara', state(3, { goal: 'Hold the harbor', plan: 'Bar the gate at dusk' })),
    makeCharacter('Rook', state(2, { goal: 'Smuggle the relic', emotion: 'restless' })),
    makeCharacter('Sable', state(1, { goal: 'Settle the debt', plan: 'Confront Mara' })),
    makeCharacter('Rowan', state(9), { relationship: 'self' }),
  ]
}

/** Build the real state block for the cast and render a shipped template through the real engine. */
function renderShippedTemplate(templateId: string, actionType: string): string {
  const template = storyTemplates.find((candidate) => candidate.id === templateId)
  if (!template) throw new Error(`Missing narrative template: ${templateId}`)

  const npcStateBlock = buildNpcStateBlock(threeNpcCast(), null, NOW)
  const context = new ContextBuilder().add({
    npcStateBlock,
    actionType,
    pov: 'third',
    tense: 'present',
    protagonistName: 'Rowan',
  })

  const output = templateEngine.render(template.content, context.getContext())
  if (output === null) throw new Error(`Could not render narrative template: ${templateId}`)
  return output
}

function expectFullyRendered(output: string): void {
  expect(output).not.toMatch(/\{%|\{\{/)
}

describe('NPC agency turn-structure: end-to-end ctx flow', () => {
  it.each(['adventure', 'creative-writing'])(
    '%s: actionType="continue" renders the WORLD-RESOLVE turn carrying the [NPC CURRENT STATE] block',
    (templateId) => {
      const output = renderShippedTemplate(templateId, 'continue')

      expect(output).toContain(WORLD_RESOLVE_MARKER)
      expect(output).toContain(NPC_STATE_HEADER)
      // All three NPC states survive the block build + ctx injection + render.
      expect(output).toContain('• Mara:')
      expect(output).toContain('• Rook:')
      expect(output).toContain('• Sable:')
      // The protagonist is never listed as an NPC.
      expect(output).not.toContain('• Rowan:')
      expectFullyRendered(output)
    },
  )

  it.each(['adventure', 'creative-writing'])(
    '%s: actionType="do" selects the default turn-shaped branch (no WORLD-RESOLVE) but still injects the block',
    (templateId) => {
      const output = renderShippedTemplate(templateId, 'do')

      expect(output).not.toContain(WORLD_RESOLVE_MARKER)
      expect(output).toContain(NPC_STATE_HEADER)
      expect(output).toContain('turn-shaped')
      expectFullyRendered(output)
    },
  )

  it('buildPrompts injects entry-metadata actionType + state block into the rendered system prompt', async () => {
    databaseBoundary.getPackTemplate.mockImplementation(
      async (_packId: string, templateId: string) => {
        const template = storyTemplates.find((candidate) => candidate.id === templateId)
        return template ? { content: template.content } : null
      },
    )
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
        characters: threeNpcCast(),
        locations: [],
        items: [],
        storyBeats: [],
      },
    )

    expect(generationBoundary.generateNarrative).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining(WORLD_RESOLVE_MARKER),
      }),
    )
    expect(generationBoundary.generateNarrative).toHaveBeenCalledWith(
      expect.objectContaining({
        system: expect.stringContaining(NPC_STATE_HEADER),
      }),
    )
  })
})

describe('NPC agency turn-structure: custom system prompt degradation (G9)', () => {
  // The production path renders customSystemPrompt through this exact engine with
  // the same ctx that carries npcStateBlock + actionType (NarrativeService.ts:613).
  function ctxWithAgencyVariables() {
    return new ContextBuilder()
      .add({
        npcStateBlock: buildNpcStateBlock(threeNpcCast(), null, NOW),
        actionType: 'continue',
        pov: 'third',
        tense: 'present',
        protagonistName: 'Rowan',
      })
      .getContext()
  }

  it('a custom prompt omitting the new variables renders without error and without the block', () => {
    const legacyPrompt = [
      'You are a collaborative narrator.',
      'Write vivid prose for {{ protagonistName }}.',
      'Never address the reader directly.',
    ].join('\n')

    const output = templateEngine.render(legacyPrompt, ctxWithAgencyVariables())

    // strictVariables:false → unknown/omitted variables never fail the render.
    expect(output).not.toBeNull()
    expect(output).toContain('Write vivid prose for Rowan.')
    // Silent degradation: the block is NOT injected unless the template asks for it.
    expect(output).not.toContain(NPC_STATE_HEADER)
    expect(output).not.toContain('• Mara:')
    expect(output).not.toContain('WORLD-RESOLVE TURN:')
  })

  it('a custom prompt referencing {{ npcStateBlock }} and {{ actionType }} receives them', () => {
    const optedInPrompt = [
      'You are a collaborative narrator for {{ protagonistName }}.',
      'Current action: {{ actionType }}.',
      '{{ npcStateBlock }}',
    ].join('\n')

    const output = templateEngine.render(optedInPrompt, ctxWithAgencyVariables())

    expect(output).not.toBeNull()
    expect(output).toContain('Current action: continue.')
    expect(output).toContain(NPC_STATE_HEADER)
    expect(output).toContain('• Mara:')
  })

  it('a custom prompt referencing a wholly unknown variable still degrades silently', () => {
    const output = templateEngine.render(
      'Narrator for {{ protagonistName }}. {{ someVariableThatDoesNotExist }}',
      ctxWithAgencyVariables(),
    )

    expect(output).not.toBeNull()
    expect(output).toContain('Narrator for Rowan.')
    expectFullyRendered(output ?? '')
  })
})
