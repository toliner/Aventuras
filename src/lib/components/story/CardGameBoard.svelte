<script lang="ts">
  import { story } from '#lib/stores/story.svelte.ts'
  import { ui } from '#lib/stores/ui.svelte.ts'
  import { Button } from '#lib/components/ui/button/index.ts'
  import { Input } from '#lib/components/ui/input/index.ts'
  import { CardDeckService } from '#lib/services/card-game/CardDeckService.ts'
  import { createCardCampaign } from '#lib/services/card-game/factory.ts'
  import { database } from '#lib/services/database.ts'
  import { DEFAULT_PACK_ID } from '#lib/services/packs/binding.ts'
  import { errMessage } from '#lib/utils/error.ts'
  import { cloneCardData } from '#lib/services/card-game/clone.ts'
  import * as Dialog from '#lib/components/ui/dialog/index.ts'
  import type { CardDefinition } from '#lib/types/index.ts'
  import { BookOpen, ChevronDown, ChevronUp, Eye, Loader2, Swords } from '@lucide/svelte'

  let collapsed = $state(false)
  let nextOpponent = $state('A New Rival')
  let nextTheme = $state('a deck born from the current story conflict')
  let startingNext = $state(false)
  let detailCard = $state<CardDefinition | null>(null)
  let deckListOpen = $state(false)

  const campaign = $derived(story.cardGameState)
  const cardEditsBlocked = $derived(story.isGenerationLeaseHeld || story.hasUnresolvedCardAction)
  const duel = $derived(campaign?.currentDuel ?? null)
  const player = $derived(
    duel ? Object.values(duel.participants).find((p) => p.kind === 'player') : undefined,
  )
  const opponent = $derived(
    duel ? Object.values(duel.participants).find((p) => p.kind === 'ai') : undefined,
  )
  const manifested = $derived(
    campaign
      ? Object.values(campaign.collection).filter(
          (card) => card.origin === 'manifested' && !campaign.playerCollection.includes(card.id),
        )
      : [],
  )
  const opponentCandidates = $derived(
    story.activeCharacters.filter((character) => character.relationship !== 'self'),
  )
  const playerDeckCards = $derived(
    campaign
      ? campaign.playerDeck
          .map((definitionId) => campaign.collection[definitionId])
          .filter((card): card is CardDefinition => card !== undefined)
      : [],
  )

  function definition(instanceId: string | null) {
    if (!instanceId || !duel || !campaign) return null
    const card = duel.instances[instanceId]
    return card ? campaign.collection[card.definitionId] : null
  }

  function cardTitle(instanceId: string | null, hidden = false): string {
    if (!instanceId) return 'Empty'
    if (hidden) return 'Face-down card'
    return definition(instanceId)?.name ?? 'Unknown card'
  }

  function stats(instanceId: string): string {
    if (!duel) return ''
    const instance = duel.instances[instanceId]
    const card = definition(instanceId)
    if (!instance || !card || card.type !== 'monster') return ''
    return `ATK ${(card.attack ?? 0) + instance.attackModifier} / DEF ${(card.defense ?? 0) + instance.defenseModifier}`
  }

  function printedStats(card: CardDefinition): string {
    return card.type === 'monster' ? `ATK ${card.attack ?? 0} / DEF ${card.defense ?? 0}` : ''
  }

  function definitionZone(definitionId: string): string {
    if (!duel) return 'between duels'
    const card = Object.values(duel.instances).find(
      (instance) => instance.definitionId === definitionId,
    )
    return card?.zone ?? 'unknown'
  }

  async function startNextDuel() {
    const previous = campaign
    if (!previous || previous.currentDuel?.status === 'active' || cardEditsBlocked) return
    startingNext = true
    try {
      const lease = story.acquireGenerationLease()
      try {
        const packId = (await database.getStoryPackId(lease.storyId)) ?? DEFAULT_PACK_ID
        const opponentName = nextOpponent
        const theme = nextTheme
        const generated = await new CardDeckService(packId).generateDeck(
          theme,
          `a signature card embodying ${opponentName}`,
          'dramatic counterplay',
        )
        const playerCards = previous.playerDeck
          .map((id) => previous.collection[id])
          .filter((card) => card !== undefined)
        if (playerCards.length !== 20) throw new Error('The player deck must contain 20 cards')
        const next = createCardCampaign(
          player?.name ?? story.protagonist?.name ?? 'Player',
          opponentName,
          playerCards,
          generated.cards,
        )
        next.precedents = previous.precedents.filter((p) => p.scope === 'campaign')
        for (const id of previous.playerCollection) {
          if (previous.collection[id]) next.collection[id] = previous.collection[id]
        }
        next.playerCollection = [...new Set([...next.playerDeck, ...previous.playerCollection])]
        await story.commitCardGameState(
          next,
          `${opponentName} challenges you to a new duel with ${theme}.`,
          lease,
        )
      } finally {
        lease.finish()
      }
    } catch (error) {
      ui.showToast(errMessage(error), 'error')
    } finally {
      startingNext = false
    }
  }

  async function adoptManifested(definitionId: string) {
    if (!campaign || cardEditsBlocked || campaign.playerCollection.includes(definitionId)) return
    const next = cloneCardData(campaign)
    next.playerCollection.push(definitionId)
    next.collection[definitionId] = { ...next.collection[definitionId], origin: 'manual' }
    for (const instance of Object.values(next.currentDuel?.instances ?? {})) {
      if (instance.definitionId === definitionId) instance.temporary = false
    }
    try {
      await story.commitCardGameState(
        next,
        `${next.collection[definitionId].name} was added to the card collection.`,
      )
    } catch (error) {
      ui.showToast(errMessage(error), 'error')
    }
  }
</script>

{#if duel && player && opponent && campaign}
  <section
    class="border-border bg-background/95 sticky top-0 z-20 rounded-xl border shadow-lg backdrop-blur"
  >
    <button
      class="flex w-full items-center justify-between p-3 text-left"
      onclick={() => (collapsed = !collapsed)}
    >
      <div class="flex items-center gap-3">
        <Swords class="text-primary h-5 w-5" />
        <div>
          <strong>Turn {duel.turnNumber}</strong><span class="text-muted-foreground ml-2 text-sm"
            >{duel.status === 'active' ? `${duel.phase} phase` : 'Duel complete'}</span
          >
        </div>
      </div>
      {#if collapsed}<ChevronDown class="h-4 w-4" />{:else}<ChevronUp class="h-4 w-4" />{/if}
    </button>
    {#if !collapsed}
      <div class="space-y-3 border-t p-3">
        <div class="grid grid-cols-2 gap-3 text-sm">
          <div class="rounded-lg bg-red-500/10 p-2">
            <div class="font-medium">{opponent.name}</div>
            <div class="text-xl font-bold text-red-400">{opponent.lifePoints} LP</div>
            <div class="text-muted-foreground">
              Deck {opponent.deck.length} · Hand {opponent.hand.length} · Grave {opponent.graveyard
                .length}
            </div>
          </div>
          <div class="rounded-lg bg-blue-500/10 p-2 text-right">
            <div class="font-medium">{player.name}</div>
            <div class="text-xl font-bold text-blue-400">{player.lifePoints} LP</div>
            <div class="text-muted-foreground">
              Deck {player.deck.length} · Hand {player.hand.length} · Grave {player.graveyard
                .length}
            </div>
            <button
              type="button"
              class="text-primary mt-1 inline-flex items-center gap-1 text-xs hover:underline"
              onclick={() => (deckListOpen = true)}
            >
              <BookOpen class="h-3 w-3" /> View all 20 cards
            </button>
          </div>
        </div>

        <div class="space-y-1">
          <div class="text-muted-foreground text-xs uppercase">Opponent field</div>
          <div class="grid grid-cols-5 gap-1">
            {#each [...opponent.monsterField, ...opponent.spellTrapField] as id, index (index)}
              {@const hidden = !!id && !!duel.instances[id] && !duel.instances[id].faceUp}
              <div
                title={cardTitle(id, hidden)}
                class="border-border bg-card min-h-14 rounded border p-1 text-[10px] leading-tight"
              >
                {cardTitle(id, hidden)}{#if id && !hidden}<div class="text-muted-foreground">
                    {stats(id)}
                  </div>{/if}
              </div>
            {/each}
          </div>
        </div>

        <div class="space-y-1">
          <div class="text-muted-foreground text-xs uppercase">Your field</div>
          <div class="grid grid-cols-5 gap-1">
            {#each [...player.monsterField, ...player.spellTrapField] as id, index (index)}
              <div
                title={cardTitle(id)}
                class="border-border bg-card min-h-14 rounded border p-1 text-[10px] leading-tight"
              >
                {cardTitle(id)}{#if id}<div class="text-muted-foreground">{stats(id)}</div>{/if}
              </div>
            {/each}
          </div>
        </div>

        <div class="space-y-1">
          <div class="text-muted-foreground text-xs uppercase">
            Your hand — select cards to reference
          </div>
          <div class="flex gap-2 overflow-x-auto pb-1">
            {#each player.hand as id, index (index)}
              {@const card = definition(id)}
              <div
                class="border-border bg-card flex w-40 shrink-0 flex-col rounded-lg border text-left text-xs {story.selectedCardInstanceIds.includes(
                  id,
                )
                  ? 'ring-primary ring-2'
                  : ''}"
              >
                <button
                  type="button"
                  onclick={() => story.toggleSelectedCard(id)}
                  disabled={story.isGenerationLeaseHeld}
                  class="min-h-24 flex-1 p-2 text-left"
                  aria-pressed={story.selectedCardInstanceIds.includes(id)}
                >
                  <div class="font-semibold break-words">{card?.name}</div>
                  <div class="text-muted-foreground mt-1 line-clamp-4 break-words">
                    {card?.printedEffect}
                  </div>
                  {#if card?.type === 'monster'}<div class="mt-1">{stats(id)}</div>{/if}
                </button>
                <button
                  type="button"
                  class="border-border text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 border-t px-2 py-1.5"
                  onclick={() => (detailCard = card)}
                  disabled={!card}
                  title="View full card text"
                >
                  <Eye class="h-3 w-3" /> Full details
                </button>
              </div>
            {/each}
          </div>
        </div>

        {#if campaign.lastRuling}<div class="rounded-md bg-amber-500/10 p-2 text-xs">
            <strong>Last ruling:</strong>
            {campaign.lastRuling.interpretation}
          </div>{/if}
        {#if duel.status === 'completed'}
          <div class="border-border space-y-2 rounded-lg border p-3">
            <div class="font-medium">
              {duel.winnerId
                ? `${duel.participants[duel.winnerId]?.name ?? 'Unknown'} wins`
                : 'Draw'}
            </div>
            {#if manifested.length}<div class="space-y-1 text-sm">
                <div class="font-medium">Manifested cards</div>
                {#each manifested as card (card.id)}<div
                    class="flex items-center justify-between rounded bg-purple-500/10 p-2"
                  >
                    <span>{card.name}</span><Button
                      size="sm"
                      variant="secondary"
                      onclick={() => adoptManifested(card.id)}
                      disabled={cardEditsBlocked}>Add to collection</Button
                    >
                  </div>{/each}
              </div>{/if}
            <div class="grid gap-2 sm:grid-cols-2">
              <Input
                bind:value={nextOpponent}
                list="card-game-opponents"
                placeholder="Next opponent"
              /><datalist id="card-game-opponents">
                {#each opponentCandidates as character (character.id)}
                  <option value={character.name}></option>
                {/each}
              </datalist><Input bind:value={nextTheme} placeholder="Opponent deck theme" />
            </div>
            <Button onclick={startNextDuel} disabled={cardEditsBlocked} class="gap-2"
              >{#if startingNext}<Loader2 class="h-4 w-4 animate-spin" />{/if}Start next duel</Button
            >
          </div>
        {/if}
      </div>
    {/if}
  </section>

  <Dialog.Root
    open={detailCard !== null}
    onOpenChange={(open) => {
      if (!open) detailCard = null
    }}
  >
    <Dialog.Content class="max-h-[85vh] overflow-y-auto sm:max-w-xl">
      {#if detailCard}
        <Dialog.Header>
          <Dialog.Title>{detailCard.name}</Dialog.Title>
          <Dialog.Description class="capitalize">{detailCard.type} card</Dialog.Description>
        </Dialog.Header>
        <div class="space-y-4">
          <p class="text-sm leading-relaxed break-words whitespace-pre-wrap">
            {detailCard.printedEffect}
          </p>
          {#if detailCard.type === 'monster'}
            <div class="font-mono text-sm font-semibold">{printedStats(detailCard)}</div>
          {/if}
          {#if detailCard.tags.length}
            <div class="flex flex-wrap gap-1">
              {#each detailCard.tags as tag, index (index)}
                <span class="bg-muted rounded px-2 py-1 text-xs">{tag}</span>
              {/each}
            </div>
          {/if}
          {#if campaign.precedents.some((precedent) => precedent.subjectCardId === detailCard?.id)}
            <div class="space-y-2 border-t pt-3">
              <div class="text-sm font-medium">Additional rulings</div>
              {#each campaign.precedents.filter((precedent) => precedent.subjectCardId === detailCard?.id) as precedent (precedent.id)}
                <p class="rounded bg-amber-500/10 p-2 text-sm">{precedent.statement}</p>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </Dialog.Content>
  </Dialog.Root>

  <Dialog.Root bind:open={deckListOpen}>
    <Dialog.Content class="flex max-h-[90vh] max-w-3xl flex-col overflow-hidden">
      <Dialog.Header>
        <Dialog.Title>Your deck list</Dialog.Title>
        <Dialog.Description>
          All {playerDeckCards.length} cards · {player.deck.length} currently remain in the deck
        </Dialog.Description>
      </Dialog.Header>
      <div class="min-h-0 space-y-2 overflow-y-auto pr-2">
        {#each playerDeckCards as card, index (`${card.id}-${index}`)}
          <article class="border-border rounded-lg border p-3">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div class="font-medium">{index + 1}. {card.name}</div>
                <div class="text-muted-foreground text-xs capitalize">
                  {card.type} · {definitionZone(card.id)}
                </div>
              </div>
              {#if card.type === 'monster'}
                <div class="font-mono text-xs font-semibold">{printedStats(card)}</div>
              {/if}
            </div>
            <p class="text-muted-foreground mt-2 text-sm break-words whitespace-pre-wrap">
              {card.printedEffect}
            </p>
          </article>
        {/each}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
