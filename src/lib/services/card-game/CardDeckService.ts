import { BaseAIService } from '#lib/services/ai/BaseAIService.ts'
import {
  cardDefinitionSchema,
  generatedDeckSchema,
  type GeneratedDeck,
} from '#lib/services/ai/sdk/schemas/card-game.ts'
import type { CardDefinition } from '#lib/types/index.ts'
import { ContextBuilder } from '#lib/services/context/context-builder.ts'

export class CardDeckService extends BaseAIService {
  constructor(private readonly packId: string = 'default-pack') {
    super('cardDeckGeneration')
  }

  async generateDeck(theme: string, ace: string, playStyle: string): Promise<GeneratedDeck> {
    const ctx = await ContextBuilder.forPackId(this.packId)
    ctx.add({ deckTheme: theme, aceCardConcept: ace, cardPlayStyle: playStyle })
    const { system, user } = await ctx.render('card-deck-generation')
    return this.generate(generatedDeckSchema, system, user, 'card-deck-generation')
  }

  async generateCard(
    theme: string,
    ace: string,
    playStyle: string,
    existingNames: string[],
  ): Promise<CardDefinition> {
    const ctx = await ContextBuilder.forPackId(this.packId)
    ctx.add({
      deckTheme: theme,
      aceCardConcept: ace,
      cardPlayStyle: playStyle,
      existingCardNames: existingNames.join(', '),
    })
    const { system, user } = await ctx.render('card-generation')
    return this.generate(cardDefinitionSchema, system, user, 'card-generation')
  }
}
