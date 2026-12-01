import type { CardDefinition } from '#lib/types/index.ts'
import { CardDeckService } from '#lib/services/card-game/CardDeckService.ts'

export class CardSetupStore {
  theme = $state('mythic creatures bound by friendship')
  ace = $state('a dragon that evolves when its duelist refuses to give up')
  playStyle = $state('dramatic combos and reversals')
  opponentName = $state('The First Rival')
  opponentTheme = $state('cold mechanical knights')
  playerDeck = $state<CardDefinition[]>([])
  opponentDeck = $state<CardDefinition[]>([])
  isGenerating = $state(false)
  regeneratingIndex = $state<number | null>(null)
  error = $state<string | null>(null)

  async generate(packId: string = 'default-pack'): Promise<void> {
    if (this.isGenerating) return
    this.isGenerating = true
    this.error = null
    try {
      const service = new CardDeckService(packId)
      const [player, opponent] = await Promise.all([
        service.generateDeck(this.theme, this.ace, this.playStyle),
        service.generateDeck(
          this.opponentTheme,
          `a signature card embodying ${this.opponentName}`,
          'confident counterplay',
        ),
      ])
      this.playerDeck = player.cards
      this.opponentDeck = opponent.cards
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Failed to generate decks'
    } finally {
      this.isGenerating = false
    }
  }

  updateCard(index: number, changes: Partial<CardDefinition>): void {
    this.playerDeck = this.playerDeck.map((card, i) =>
      i === index ? { ...card, ...changes } : card,
    )
  }

  async regenerateCard(index: number, packId: string = 'default-pack'): Promise<void> {
    if (this.isGenerating || this.regeneratingIndex !== null || !this.playerDeck[index]) return
    this.regeneratingIndex = index
    this.error = null
    try {
      const replacement = await new CardDeckService(packId).generateCard(
        this.theme,
        this.ace,
        this.playStyle,
        this.playerDeck.filter((_, i) => i !== index).map((card) => card.name),
      )
      this.playerDeck = this.playerDeck.map((card, i) =>
        i === index ? { ...replacement, id: card.id } : card,
      )
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Failed to regenerate the card'
    } finally {
      this.regeneratingIndex = null
    }
  }
}
