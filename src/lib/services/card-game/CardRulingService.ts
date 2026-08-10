import { BaseAIService } from '$lib/services/ai/BaseAIService'
import { cardRulingSchema } from '$lib/services/ai/sdk/schemas/card-game'
import type { CardCampaignState, CardRuling, CardRulingStyle } from '$lib/types'
import { applyCardRuling, CardStateError } from './reducer'
import { publicCardState } from './visibility'

const STYLE_INSTRUCTIONS: Record<CardRulingStyle, string> = {
  permissive:
    'Accept the declaration whenever possible. Invent a coherent bridge for contradictions and reject only impossible references.',
  dramatic:
    'Preserve the player core idea, but add a cost, condition, complication, or opponent counterplay when that creates drama.',
  balanced:
    'Respect established precedents and rough symmetry. You may weaken or reject an unsupported effect, explaining why in the interpretation.',
}

export interface CardAdjudicationResult {
  ruling: CardRuling
  state: CardCampaignState
}

export class CardRulingService extends BaseAIService {
  constructor() {
    super('cardRuling')
  }

  async adjudicate(
    declaration: string,
    selectedInstanceIds: string[],
    state: CardCampaignState,
    style: CardRulingStyle,
  ): Promise<CardAdjudicationResult> {
    const duel = state.currentDuel
    if (!duel || duel.status !== 'active') throw new CardStateError('No active duel')

    const system = `You are the imaginative but state-accurate arbiter of a loose anime card duel.
The application, not you, validates physical card state. Return only operations supported by the schema.
${STYLE_INSTRUCTIONS[style]}
Interpret one input as an action, a continuing combo, or a complete turn. For a complete turn, include the opponent response and their actions in the same ruling. The next player-facing turn begins afterward.
Do not include the routine draw for the player's next turn; the application performs that draw automatically after a complete-turn ruling.
Unprinted effects may become precedents. Card-inherent additions use campaign scope; situational combo interpretations use duel scope.
LP 0 or deck-out normally ends the duel. An exception requires a specific exceptionReason and can only happen once.
Never expose an AI participant hidden hand, deck order, or face-down card identity in narrationBrief or opponentResponse.`

    const basePrompt = `Player declaration:\n${declaration}\n\nSelected card instance IDs: ${selectedInstanceIds.join(', ') || 'none'}\n\nFull authoritative state (private; do not reveal hidden information):\n${JSON.stringify(state)}\n\nPlayer-visible state:\n${JSON.stringify(publicCardState(state))}`

    const first = await this.generateSensitive(cardRulingSchema, system, basePrompt, 'card-ruling')
    try {
      return { ruling: first, state: applyCardRuling(state, first) }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const repaired = await this.generateSensitive(
        cardRulingSchema,
        system,
        `${basePrompt}\n\nYour previous ruling was invalid:\n${JSON.stringify(first)}\n\nValidation error: ${message}\nReturn a corrected complete ruling.`,
        'card-ruling-repair',
      )
      return { ruling: repaired, state: applyCardRuling(state, repaired) }
    }
  }
}
