<script lang="ts">
  import { story } from '$lib/stores/story.svelte'
  import { ui } from '$lib/stores/ui.svelte'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { CardDeckService } from '$lib/services/card-game/CardDeckService'
  import { createCardCampaign } from '$lib/services/card-game/factory'
  import { database } from '$lib/services/database'
  import { ChevronDown, ChevronUp, Loader2, Swords } from 'lucide-svelte'

  let collapsed = $state(false)
  let nextOpponent = $state('A New Rival')
  let nextTheme = $state('a deck born from the current story conflict')
  let startingNext = $state(false)

  const campaign = $derived(story.cardGameState)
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

  async function startNextDuel() {
    if (!campaign || startingNext) return
    startingNext = true
    try {
      const packId = story.currentStory
        ? ((await database.getStoryPackId(story.currentStory.id)) ?? 'default-pack')
        : 'default-pack'
      const generated = await new CardDeckService(packId).generateDeck(
        nextTheme,
        `a signature card embodying ${nextOpponent}`,
        'dramatic counterplay',
      )
      const playerCards = campaign.playerDeck
        .map((id) => campaign.collection[id])
        .filter((card) => card !== undefined)
      if (playerCards.length !== 20) throw new Error('The player deck must contain 20 cards')
      const next = createCardCampaign(
        player?.name ?? story.protagonist?.name ?? 'Player',
        nextOpponent,
        playerCards,
        generated.cards,
      )
      next.precedents = campaign.precedents.filter((p) => p.scope === 'campaign')
      for (const id of campaign.playerCollection) {
        if (campaign.collection[id]) next.collection[id] = campaign.collection[id]
      }
      next.playerCollection = [...new Set([...next.playerDeck, ...campaign.playerCollection])]
      await story.addEntry(
        'system',
        `${nextOpponent} challenges you to a new duel with ${nextTheme}.`,
        { source: 'card-game' },
        undefined,
        undefined,
        next,
      )
    } catch (error) {
      ui.showToast(
        error instanceof Error ? error.message : 'Failed to start the next duel',
        'error',
      )
    } finally {
      startingNext = false
    }
  }

  async function adoptManifested(definitionId: string) {
    if (!campaign || campaign.playerCollection.includes(definitionId)) return
    const next = structuredClone(campaign)
    next.playerCollection.push(definitionId)
    next.collection[definitionId] = { ...next.collection[definitionId], origin: 'manual' }
    for (const instance of Object.values(next.currentDuel?.instances ?? {})) {
      if (instance.definitionId === definitionId) instance.temporary = false
    }
    await story.commitCardGameState(
      next,
      `${next.collection[definitionId].name} was added to the card collection.`,
    )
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
            {#each player.hand as id (id)}
              {@const card = definition(id)}
              <button
                onclick={() => story.toggleSelectedCard(id)}
                class="border-border bg-card w-32 shrink-0 rounded-lg border p-2 text-left text-xs {story.selectedCardInstanceIds.includes(
                  id,
                )
                  ? 'ring-primary ring-2'
                  : ''}"
              >
                <div class="font-semibold">{card?.name}</div>
                <div class="text-muted-foreground mt-1 line-clamp-3">{card?.printedEffect}</div>
                {#if card?.type === 'monster'}<div class="mt-1">{stats(id)}</div>{/if}
              </button>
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
                      onclick={() => adoptManifested(card.id)}>Add to collection</Button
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
            <Button onclick={startNextDuel} disabled={startingNext} class="gap-2"
              >{#if startingNext}<Loader2 class="h-4 w-4 animate-spin" />{/if}Start next duel</Button
            >
          </div>
        {/if}
      </div>
    {/if}
  </section>
{/if}
