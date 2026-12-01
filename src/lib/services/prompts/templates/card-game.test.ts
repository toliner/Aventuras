import { describe, expect, it } from 'vitest'
import { templateEngine } from '#lib/services/templates/engine.ts'
import { PROMPT_TEMPLATES } from './index'

const CARD_TEMPLATE_IDS = [
  'card-game',
  'card-ruling',
  'card-ruling-repair',
  'card-deck-generation',
  'card-generation',
  'opening-generation-card-game',
  'opening-refinement-card-game',
]

describe('card-game prompt templates', () => {
  it('exposes every card-game prompt through the Vault template registry', () => {
    for (const id of CARD_TEMPLATE_IDS) {
      const template = PROMPT_TEMPLATES.find((candidate) => candidate.id === id)
      expect(template, `missing ${id}`).toBeDefined()
      expect(template?.content.trim()).not.toBe('')
      expect(template?.userContent?.trim(), `missing user prompt for ${id}`).not.toBe('')
    }
  })

  it.each(['full', 'minimal', 'none'])(
    'renders the current authoritative ruling with %s narrator reinforcement',
    (narratorReinforcement) => {
      const template = PROMPT_TEMPLATES.find((candidate) => candidate.id === 'card-game')!
      const rendered = templateEngine.render(template.userContent!, {
        narratorReinforcement,
        cardHistoryEntries: [{ type: 'narration', content: 'The rival draws.', ruling: '' }],
        currentAction: 'I summon the impossible dragon.',
        authoritativeCardRuling: '{"interpretation":"The summon succeeds"}',
      })
      expect(rendered).toContain('[NARRATIVE]')
      expect(rendered).toContain('The rival draws.')
      expect(rendered).toContain('I summon the impossible dragon.')
      expect(rendered).toContain('[AUTHORITATIVE CARD RULING]')
      expect(rendered).toContain('The summon succeeds')
      expect(rendered?.includes('You narrate an anime-inspired card duel.')).toBe(
        narratorReinforcement !== 'none',
      )
    },
  )

  it('keeps ruling-style behavior in the editable ruling template', () => {
    const template = PROMPT_TEMPLATES.find((candidate) => candidate.id === 'card-ruling')!
    const permissive = templateEngine.render(template.content, { cardRulingStyle: 'permissive' })
    const balanced = templateEngine.render(template.content, { cardRulingStyle: 'balanced' })
    expect(permissive).toContain('Accept the declaration whenever possible')
    expect(balanced).toContain('rough symmetry')
  })
})
