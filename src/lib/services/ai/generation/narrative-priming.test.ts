import { describe, expect, it } from 'vitest'
import { Liquid } from 'liquidjs'
import { storyTemplates } from '#lib/services/prompts/templates/narrative.ts'

const engine = new Liquid()
const adventure = storyTemplates.find((template) => template.id === 'adventure')
const povs = ['first', 'second', 'third'] as const
const tenses = ['present', 'past'] as const

describe('adventure narrator reinforcement', () => {
  it.each(povs.flatMap((pov) => tenses.map((tense) => ({ pov, tense }))))(
    'preserves NPC initiative and player agency in $pov person and $tense tense',
    async ({ pov, tense }) => {
      const userContent = adventure?.userContent
      if (!userContent) throw new Error('The adventure prompt has no user template')
      const reinforcement = await engine.parseAndRender(userContent, {
        narratorReinforcement: 'full',
        protagonistName: 'Rowan',
        pov,
        tense,
      })

      expect(reinforcement).toContain(
        'they pursue their own agendas and act on their own initiative',
      )
      expect(reinforcement).toContain(
        'you may freely show their actions, dialogue, thoughts, and emotions',
      )
      expect(reinforcement).toMatch(/NEVER write .*dialogue, decisions, or inner thoughts/)
      expect(reinforcement).toContain(`${pov} person`)
      expect(reinforcement).toContain(`${tense} tense`)
      expect(reinforcement).not.toMatch(
        /see, hear, and experience|saw, heard, and experienced|experiences and the world around them|first action/,
      )
    },
  )
})
