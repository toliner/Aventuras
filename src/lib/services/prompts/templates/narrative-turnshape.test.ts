import { describe, expect, it } from 'vitest'
import { templateEngine } from '#lib/services/templates/engine.ts'
import type { TemplateContext } from '#lib/services/templates/types.ts'
import { storyTemplates } from './narrative'

const PROTAGONIST = 'Rowan'
const NPC_STATE_BLOCK = `[NPC CURRENT STATE]
Mara: The council vote is DUE.
Rook: The tunnel collapse is IMMINENT.`
const WORLD_RESOLVE_MARKER = 'WORLD-RESOLVE TURN:'

const actionTypes = ['do', 'continue', 'wait', 'time', ''] as const
const worldResolveActionTypes = new Set(['continue', 'wait', 'time'])

const baseVariables: TemplateContext = {
  genre: '',
  tone: '',
  settingDescription: '',
  themes: '',
  pov: 'third',
  tense: 'present',
  protagonistName: PROTAGONIST,
  visualProseMode: false,
  visualProseInstructions: '',
  inlineImageMode: false,
  inlineImageInstructions: '',
  storyTime: '',
  tieredContextBlock: '',
  npcStateBlock: '',
  chapterSummaries: '',
  styleGuidance: '',
  actionType: '',
}

const renderCases = [
  ...[
    { templateId: 'adventure', pov: 'first', tense: 'present' },
    { templateId: 'adventure', pov: 'second', tense: 'present' },
    { templateId: 'adventure', pov: 'third', tense: 'past' },
    { templateId: 'creative-writing', pov: 'first', tense: 'present' },
    { templateId: 'creative-writing', pov: 'second', tense: 'present' },
    { templateId: 'creative-writing', pov: 'third', tense: 'past' },
  ].flatMap((view) =>
    actionTypes.flatMap((actionType) =>
      [NPC_STATE_BLOCK, ''].map((npcStateBlock) => ({ ...view, actionType, npcStateBlock })),
    ),
  ),
]

function narrativeTemplate(templateId: string) {
  const template = storyTemplates.find((candidate) => candidate.id === templateId)
  if (!template) {
    throw new Error(`Missing narrative template: ${templateId}`)
  }
  return template
}

function renderNarrative(templateId: string, variables: TemplateContext): string {
  const output = templateEngine.render(narrativeTemplate(templateId).content, variables)
  if (output === null) {
    throw new Error(`Could not render narrative template: ${templateId}`)
  }
  return output
}

function expectFullyRendered(output: string): void {
  expect(output).not.toMatch(/\{%|\{\{/)
}

describe('narrative turn-shape templates', () => {
  it.each(renderCases)(
    'Given $templateId/$pov with actionType="$actionType" and NPC state "$npcStateBlock", when rendered, then it selects the structural turn shape',
    ({ templateId, pov, tense, actionType, npcStateBlock }) => {
      const output = renderNarrative(templateId, {
        ...baseVariables,
        pov,
        tense,
        actionType,
        npcStateBlock,
      })

      expect(output.includes(WORLD_RESOLVE_MARKER)).toBe(worldResolveActionTypes.has(actionType))
      expect(output.includes(NPC_STATE_BLOCK)).toBe(npcStateBlock !== '')
      expect(output).not.toContain('Ground all description in what the player character perceives')
      expectFullyRendered(output)

      if (templateId === 'adventure') {
        expect(output).toContain(
          `- Writing any actions, dialogue, thoughts, or decisions for the player, ${PROTAGONIST}`,
        )
        expect(output).toContain(
          pov === 'second'
            ? "- NEVER write the player's dialogue, thoughts, or decisions."
            : "- NEVER write the protagonist's dialogue, thoughts, or decisions.",
        )
        expect(output).toContain(`Use ${pov.toUpperCase()} PERSON`)
      }
    },
  )

  it.each(['adventure', 'creative-writing'])(
    'Given %s with optional variables omitted, when rendered, then it succeeds without unresolved Liquid',
    (templateId) => {
      const output = renderNarrative(templateId, {
        pov: 'third',
        tense: 'present',
        protagonistName: PROTAGONIST,
      })

      expectFullyRendered(output)
    },
  )
})
