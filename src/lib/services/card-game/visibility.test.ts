import { describe, expect, it } from 'vitest'
import { createCardCampaign } from './factory.ts'
import { publicCardState } from './visibility.ts'
import type { CardDefinition, CardCampaignState } from '#lib/types/index.ts'

function deck(prefix: string): CardDefinition[] {
  return Array.from({ length: 20 }, (_, index) => ({
    id: `${prefix}-${index}`,
    name: `${prefix} secret ${index}`,
    type: 'monster' as const,
    printedEffect: `private ${prefix} effect ${index}`,
    attack: 1000,
    defense: 1000,
    tags: [],
    origin: 'generated' as const,
  }))
}

describe('publicCardState', () => {
  it('removes opponent deck and hand identities while preserving counts', () => {
    const state = createCardCampaign('Player', 'Opponent', deck('player'), deck('opponent'))
    const visible = publicCardState(state) as CardCampaignState
    const opponent = visible.currentDuel!.participants.opponent
    expect(opponent.hand).toHaveLength(5)
    expect(opponent.deck).toHaveLength(15)
    expect(opponent.hand.every((id) => id === 'hidden')).toBe(true)
    expect(JSON.stringify(visible)).not.toContain('opponent secret')
    expect(JSON.stringify(visible)).not.toContain('private opponent effect')
  })
})
