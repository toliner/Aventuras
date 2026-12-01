import { BaseAIService } from '#lib/services/ai/BaseAIService.ts'
import { cardRulingSchema } from '#lib/services/ai/sdk/schemas/card-game.ts'
import type { CardCampaignState, CardRuling, CardRulingStyle } from '#lib/types/index.ts'
import { applyCardRuling, CardStateError } from './reducer.ts'
import { publicCardState } from './visibility.ts'
import { ContextBuilder } from '#lib/services/context/context-builder.ts'

export interface CardAdjudicationResult {
  ruling: CardRuling
  state: CardCampaignState
}

export class CardRulingService extends BaseAIService {
  constructor(private readonly storyId?: string) {
    super('cardRuling')
  }

  private async context(): Promise<ContextBuilder> {
    return this.storyId
      ? ContextBuilder.forStory(this.storyId)
      : ContextBuilder.forPackId('default-pack')
  }

  async adjudicate(
    declaration: string,
    selectedInstanceIds: string[],
    state: CardCampaignState,
    style: CardRulingStyle,
  ): Promise<CardAdjudicationResult> {
    const duel = state.currentDuel
    if (!duel || duel.status !== 'active') throw new CardStateError('No active duel')

    const ctx = await this.context()
    ctx.add({
      cardDeclaration: declaration,
      selectedCardInstanceIds: selectedInstanceIds.join(', ') || 'none',
      privateCardState: JSON.stringify(state),
      publicCardState: JSON.stringify(publicCardState(state)),
      cardRulingStyle: style,
    })
    const firstPrompt = await ctx.render('card-ruling')
    const first = await this.generateSensitive(
      cardRulingSchema,
      firstPrompt.system,
      firstPrompt.user,
      'card-ruling',
    )
    try {
      return { ruling: first, state: applyCardRuling(state, first) }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      ctx.add({ previousCardRuling: JSON.stringify(first), cardValidationError: message })
      const repairPrompt = await ctx.render('card-ruling-repair')
      const repaired = await this.generateSensitive(
        cardRulingSchema,
        repairPrompt.system,
        repairPrompt.user,
        'card-ruling-repair',
      )
      return { ruling: repaired, state: applyCardRuling(state, repaired) }
    }
  }
}
