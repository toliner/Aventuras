import type { CardCampaignState, CardDuelState } from '#lib/types/index.ts'
import { cloneCardData } from './clone.ts'

/** A serialization safe for narration, debug output, and player-facing UI. */
export function publicCardState(state: CardCampaignState): unknown {
  const copy = cloneCardData(state)
  const duel = copy.currentDuel
  if (!duel) return copy
  for (const participant of Object.values(duel.participants)) {
    if (participant.kind !== 'ai') continue
    for (const id of [...participant.hand, ...participant.deck]) {
      const hidden = duel.instances[id]
      if (hidden) delete copy.collection[hidden.definitionId]
      delete duel.instances[id]
    }
    participant.hand = participant.hand.map(() => 'hidden')
    participant.deck = participant.deck.map(() => 'hidden')
    for (const id of participant.spellTrapField) {
      if (!id) continue
      const card = duel.instances[id]
      if (card && !card.faceUp) {
        delete copy.collection[card.definitionId]
        card.definitionId = 'hidden'
      }
    }
  }
  return copy
}

export function activePlayer(duel: CardDuelState) {
  return Object.values(duel.participants).find((p) => p.kind === 'player')
}
