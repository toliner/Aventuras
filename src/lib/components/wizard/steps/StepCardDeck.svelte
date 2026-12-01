<script lang="ts">
  import type { CardDefinition } from '#lib/types/index.ts'
  import { Button } from '#lib/components/ui/button/index.ts'
  import { Input } from '#lib/components/ui/input/index.ts'
  import { Textarea } from '#lib/components/ui/textarea/index.ts'
  import { Loader2, Sparkles } from '@lucide/svelte'

  interface Props {
    theme: string
    ace: string
    playStyle: string
    opponentName: string
    opponentTheme: string
    deck: CardDefinition[]
    isGenerating: boolean
    regeneratingIndex: number | null
    error: string | null
    onChange: (
      field: 'theme' | 'ace' | 'playStyle' | 'opponentName' | 'opponentTheme',
      value: string,
    ) => void
    onGenerate: () => void
    onUpdateCard: (index: number, changes: Partial<CardDefinition>) => void
    onRegenerateCard: (index: number) => void
  }
  let {
    theme,
    ace,
    playStyle,
    opponentName,
    opponentTheme,
    deck,
    isGenerating,
    regeneratingIndex,
    error,
    onChange,
    onGenerate,
    onUpdateCard,
    onRegenerateCard,
  }: Props = $props()
</script>

<div class="space-y-5">
  <div>
    <h2 class="text-xl font-semibold">Build Your Deck</h2>
    <p class="text-muted-foreground text-sm">
      Generate a 20-card starting deck, then edit any printed details.
    </p>
  </div>
  <div class="grid gap-3 sm:grid-cols-2">
    <label class="space-y-1 text-sm"
      >Deck theme<Input
        value={theme}
        oninput={(e) => onChange('theme', e.currentTarget.value)}
      /></label
    >
    <label class="space-y-1 text-sm"
      >Play style<Input
        value={playStyle}
        oninput={(e) => onChange('playStyle', e.currentTarget.value)}
      /></label
    >
    <label class="space-y-1 text-sm sm:col-span-2"
      >Ace card concept<Textarea
        value={ace}
        oninput={(e) => onChange('ace', e.currentTarget.value)}
      /></label
    >
    <label class="space-y-1 text-sm"
      >First opponent<Input
        value={opponentName}
        oninput={(e) => onChange('opponentName', e.currentTarget.value)}
      /></label
    >
    <label class="space-y-1 text-sm"
      >Opponent deck theme<Input
        value={opponentTheme}
        oninput={(e) => onChange('opponentTheme', e.currentTarget.value)}
      /></label
    >
  </div>
  <Button
    onclick={onGenerate}
    disabled={isGenerating || !theme.trim() || !ace.trim()}
    class="gap-2"
  >
    {#if isGenerating}<Loader2 class="h-4 w-4 animate-spin" />{:else}<Sparkles
        class="h-4 w-4"
      />{/if}
    {deck.length ? 'Regenerate both decks' : 'Generate both decks'}
  </Button>
  {#if error}<p class="text-sm text-red-400">{error}</p>{/if}
  {#if deck.length}
    <div class="grid gap-3 sm:grid-cols-2">
      {#each deck as card, index (card.id)}
        <div class="border-border bg-card space-y-2 rounded-lg border p-3">
          <div class="flex gap-2">
            <Input
              value={card.name}
              oninput={(e) => onUpdateCard(index, { name: e.currentTarget.value })}
            />
            <select
              class="border-border bg-background rounded-md border px-2 text-sm"
              value={card.type}
              onchange={(e) =>
                onUpdateCard(index, { type: e.currentTarget.value as CardDefinition['type'] })}
            >
              <option value="monster">Monster</option><option value="spell">Spell</option><option
                value="trap">Trap</option
              >
            </select>
          </div>
          <Textarea
            value={card.printedEffect}
            oninput={(e) => onUpdateCard(index, { printedEffect: e.currentTarget.value })}
          />
          {#if card.type === 'monster'}
            <div class="flex gap-2 text-xs">
              <label
                >ATK <Input
                  type="number"
                  value={card.attack ?? 0}
                  oninput={(e) => onUpdateCard(index, { attack: Number(e.currentTarget.value) })}
                /></label
              ><label
                >DEF <Input
                  type="number"
                  value={card.defense ?? 0}
                  oninput={(e) => onUpdateCard(index, { defense: Number(e.currentTarget.value) })}
                /></label
              >
            </div>
          {/if}
          <Button
            size="sm"
            variant="ghost"
            class="gap-2"
            disabled={isGenerating || regeneratingIndex !== null}
            onclick={() => onRegenerateCard(index)}
          >
            {#if regeneratingIndex === index}<Loader2
                class="h-3 w-3 animate-spin"
              />{:else}<Sparkles class="h-3 w-3" />{/if}
            Regenerate card
          </Button>
        </div>
      {/each}
    </div>
  {/if}
</div>
