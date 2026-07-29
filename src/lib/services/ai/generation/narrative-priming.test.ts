/**
 * Adventure-mode priming message tests for NarrativeService.
 *
 * The priming message is prepended to the user prompt on EVERY generation
 * (stream :307 and generate :363: `${primingMessage}\n\n${userPrompt}`), so
 * anything it asserts lands on every call. These tests lock the D3 asymmetry
 * into buildAdventurePriming: NPCs receive full interiority and initiative,
 * while the protagonist's dialogue, decisions, and inner thoughts stay
 * forbidden. The old perception-grounding lines ("see, hear, and experience",
 * "experiences and the world around them") re-asserted the pre-D3 constraint
 * on every call and must be absent in all pov x tense combos.
 *
 * buildAdventurePriming is private, but NarrativeService's constructor takes
 * no configuration (same construction as ServiceFactory.createNarrativeService),
 * so tests instantiate the real service and reach the pure string-building
 * method through a typed view — no I/O runs. Heavy module-scope boundaries
 * (settings store, database) are mocked per house precedent (wizardStore.test.ts).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('$lib/stores/settings.svelte', () => ({ settings: {} }))
vi.mock('$lib/stores/debug.svelte', () => ({ debug: {} }))
vi.mock('$lib/services/database', () => ({ database: {} }))

import { NarrativeService } from './NarrativeService'

type AdventurePrimingBuilder = {
  buildAdventurePriming: (pov: string, tense: string, protagonistName: string) => string
}

const PROTAGONIST = 'Rowan'

function adventurePriming(pov: string, tense: string): string {
  const service = new NarrativeService() as unknown as AdventurePrimingBuilder
  return service.buildAdventurePriming(pov, tense, PROTAGONIST)
}

/** NPC interiority permission language — identical in both POV branches. */
const NPC_INTERIORITY_PERMISSION =
  'you may freely show their actions, dialogue, thoughts, and emotions'

/** NPC agency/initiative language — identical in both POV branches. */
const NPC_INITIATIVE = 'they pursue their own agendas and act on their own initiative'

/** Pre-D3 perception-grounding phrasing that must be absent in every combo. */
const REMOVED_PERCEPTION_PHRASES = [
  'see, hear, and experience', // second person, present tense (former descWords)
  'saw, heard, and experienced', // second person, past tense (former descWords)
  'experiences and the world around them', // third person (former role bullet)
]

const combos = [
  {
    label: 'second person / present tense',
    pov: 'second',
    tense: 'present',
    ban: 'NEVER write my dialogue, decisions, or inner thoughts',
  },
  {
    label: 'second person / past tense',
    pov: 'second',
    tense: 'past',
    ban: 'NEVER write my dialogue, decisions, or inner thoughts',
  },
  {
    label: 'third person / present tense',
    pov: 'third',
    tense: 'present',
    ban: `NEVER write ${PROTAGONIST}'s dialogue, decisions, or inner thoughts - I decide those`,
  },
  {
    label: 'third person / past tense',
    pov: 'third',
    tense: 'past',
    ban: `NEVER write ${PROTAGONIST}'s dialogue, decisions, or inner thoughts - I decide those`,
  },
] as const

describe('buildAdventurePriming - D3 NPC agency asymmetry', () => {
  it.each(combos)(
    '$label: ban intact, NPC interiority permitted, perception grounding removed',
    ({ pov, tense, ban }) => {
      const priming = adventurePriming(pov, tense)

      // 1) Protagonist ban intact - full sentence, exact spelling.
      expect(priming).toContain(ban)

      // 2) NPC interiority permission + agency/initiative present.
      expect(priming).toContain(NPC_INTERIORITY_PERMISSION)
      expect(priming).toContain(NPC_INITIATIVE)

      // 3) Old perception-grounding phrasing removed in every combo.
      for (const phrase of REMOVED_PERCEPTION_PHRASES) {
        expect(priming).not.toContain(phrase)
      }

      // 4) Startup-only wording removed: priming ships on every call, not just the first.
      expect(priming).not.toContain('first action')

      // 5) POV/tense framing stays correct and distinct per combo.
      expect(priming).toContain(pov === 'third' ? 'third person' : 'second person')
      expect(priming).toContain(tense === 'past' ? 'past tense' : 'present tense')
    },
  )

  it('third person / present tense emits the full D3 trio (agency + permission + ban)', () => {
    const priming = adventurePriming('third', 'present')

    const initiativeIdx = priming.indexOf(NPC_INITIATIVE)
    const permissionIdx = priming.indexOf(NPC_INTERIORITY_PERMISSION)
    const banIdx = priming.indexOf(
      `NEVER write ${PROTAGONIST}'s dialogue, decisions, or inner thoughts`,
    )

    expect(initiativeIdx).toBeGreaterThan(-1)
    expect(permissionIdx).toBeGreaterThan(initiativeIdx)
    expect(banIdx).toBeGreaterThan(permissionIdx)

    // Emitted verbatim for QA evidence capture (.omo/evidence/task-7-*).
    console.log(`--- adventure priming: third person / present tense ---\n${priming}\n--- end ---`)
  })
})
