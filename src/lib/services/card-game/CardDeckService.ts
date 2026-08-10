import { BaseAIService } from '$lib/services/ai/BaseAIService'
import {
  cardDefinitionSchema,
  generatedDeckSchema,
  type GeneratedDeck,
} from '$lib/services/ai/sdk/schemas/card-game'
import type { CardDefinition } from '$lib/types'

export class CardDeckService extends BaseAIService {
  constructor() {
    super('cardDeckGeneration')
  }

  async generateDeck(theme: string, ace: string, playStyle: string): Promise<GeneratedDeck> {
    return this.generate(
      generatedDeckSchema,
      `Design a coherent 20-card deck for a loose anime-inspired card game. Use monster, spell, and trap cards. Monster cards need non-negative integer attack and defense. Spell and trap cards omit those stats. Effects are concise natural language and favor evocative combinations over tournament precision. Every card id must be unique, lowercase, and hyphenated. Set origin to generated.`,
      `Theme: ${theme}\nAce card concept: ${ace}\nPlay style: ${playStyle}\nCreate exactly 20 distinct card definitions.`,
      'card-deck-generation',
    )
  }

  async generateCard(
    theme: string,
    ace: string,
    playStyle: string,
    existingNames: string[],
  ): Promise<CardDefinition> {
    return this.generate(
      cardDefinitionSchema,
      `Design one replacement card for a loose anime-inspired card game. It must fit the deck while creating a fresh dramatic interaction. Monster cards need non-negative integer attack and defense; spell and trap cards omit them. Keep the printed effect concise. Use a lowercase hyphenated id and set origin to generated. Do not reuse an existing name.`,
      `Theme: ${theme}\nAce card concept: ${ace}\nPlay style: ${playStyle}\nExisting names to avoid: ${existingNames.join(', ')}`,
      'card-generation',
    )
  }
}
