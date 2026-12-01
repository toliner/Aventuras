<script lang="ts">
  import { tick } from 'svelte'
  import { slide } from 'svelte/transition'
  import { story } from '#lib/stores/story.svelte.ts'
  import { ui } from '#lib/stores/ui.svelte.ts'
  import { settings } from '#lib/stores/settings.svelte.ts'
  import { aiService } from '#lib/services/ai/index.ts'
  import { database } from '#lib/services/database.ts'
  import { ActionChoicesRefreshService } from '#lib/services/generation/index.ts'
  import {
    Sword,
    MessageCircle,
    Search,
    MapPin,
    Loader2,
    RefreshCw,
    Compass,
    Sparkles,
  } from '@lucide/svelte'
  import type { ActionChoice } from '#lib/services/ai/sdk/schemas/actionchoices.ts'
  import { Button } from '#lib/components/ui/button/index.ts'
  import { Input } from '#lib/components/ui/input/index.ts'
  import { cn } from '#lib/utils/cn.ts'
  import { sameBranchScope } from '#lib/utils/branchScope.ts'
  import { trailingAction } from '#lib/utils/storyEntries.ts'

  // Icon mapping for choice types
  const typeIcons = {
    action: Sword,
    dialogue: MessageCircle,
    examine: Search,
    move: MapPin,
  }

  // Style classes for choice types
  const typeStyles = {
    action: 'border-l-red-500/50 hover:border-l-red-400',
    dialogue: 'border-l-blue-500/50 hover:border-l-blue-400',
    examine: 'border-l-yellow-500/50 hover:border-l-yellow-400',
    move: 'border-l-green-500/50 hover:border-l-green-400',
  }

  let directionGuidance = $state('')
  let showDirectionInput = $state(false)
  let directionInputRef = $state<HTMLInputElement | null>(null)

  let refreshing = $state(false)
  const lastNarration = $derived(story.entries.findLast((entry) => entry.type === 'narration'))
  const canRefresh = $derived(
    !ui.isGenerating &&
      !ui.actionChoicesLoading &&
      !refreshing &&
      !story.isGenerationLeaseHeld &&
      !story.isSwitchingBranch &&
      !trailingAction(story.entries) &&
      !!lastNarration,
  )

  function handleChoiceClick(choice: ActionChoice) {
    // Set the pending action choice - ActionInput will pick this up and submit
    ui.setPendingActionChoice(choice.text, story.currentStory?.id)
  }

  // Key bindings for quick selection (1-4)
  function handleKeydown(event: KeyboardEvent) {
    if (ui.actionChoices.length === 0) return

    const target = (event.target ?? document.activeElement) as HTMLElement | null
    if (
      target &&
      (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)
    ) {
      return
    }

    const keyNum = parseInt(event.key)
    if (keyNum >= 1 && keyNum <= ui.actionChoices.length) {
      event.preventDefault()
      handleChoiceClick(ui.actionChoices[keyNum - 1])
    }
  }

  /**
   * Regenerate action choices, optionally steered by player-provided direction guidance.
   * Keeps the previous choices when generation returns nothing.
   */
  async function refreshChoices(direction?: string) {
    const currentStory = story.currentStory
    const scope = story.currentScope
    const narration = lastNarration
    if (!canRefresh || !currentStory || !scope || !narration) return

    const stillCurrent = () =>
      !story.isSwitchingBranch &&
      !story.isGenerationLeaseHeld &&
      !trailingAction(story.entries) &&
      !!story.currentScope &&
      sameBranchScope(scope, story.currentScope) &&
      lastNarration?.id === narration.id &&
      lastNarration.content === narration.content

    refreshing = true
    try {
      const protagonist = story.characters.find((c) => c.relationship === 'self')
      const service = new ActionChoicesRefreshService({
        generateActionChoices: aiService.generateActionChoices.bind(aiService),
        translateActionChoices: aiService.translateActionChoices.bind(aiService),
      })
      const result = await service.refresh({
        storyId: scope.storyId,
        entries: story.entries,
        worldState: {
          characters: story.characters,
          locations: story.locations,
          items: story.items,
          storyBeats: story.storyBeats,
        },
        lorebookEntries: story.lorebookEntries,
        promptContext: {
          mode: 'adventure',
          pov: story.pov,
          tense: story.tense,
          protagonistName: protagonist?.name || 'the protagonist',
          genre: currentStory.genre ?? undefined,
          settingDescription: currentStory.description ?? undefined,
          tone: currentStory.settings?.tone ?? undefined,
          themes: currentStory.settings?.themes ?? undefined,
        },
        directionGuidance: direction,
        translationSettings: settings.translationSettings,
      })

      if (!stillCurrent()) return
      if (result.choices.length === 0) {
        ui.showToast('No action choices were generated', 'warning')
        return
      }

      if ((narration.branchId ?? null) === scope.branchId) {
        try {
          await database.updateStoryEntry(narration.id, {
            suggestedActions: JSON.stringify(result.choices),
          })
          if (stillCurrent()) await story.refreshEntry(narration.id)
        } catch (error) {
          console.warn('[ActionChoices] Failed to save refreshed action choices:', error)
        }
      }

      if (!stillCurrent()) return
      ui.setActionChoices(result.choices, scope.storyId)
      showDirectionInput = false
      directionGuidance = ''
    } catch (error) {
      console.warn('[ActionChoices] Failed to refresh action choices:', error)
      if (stillCurrent()) ui.showToast('Failed to regenerate action choices', 'error')
    } finally {
      refreshing = false
    }
  }

  async function toggleDirectionInput() {
    showDirectionInput = !showDirectionInput
    if (!showDirectionInput) {
      directionGuidance = ''
      return
    }
    await tick()
    directionInputRef?.focus()
  }

  function handleDirectionKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault()
      const direction = directionGuidance.trim()
      if (direction && canRefresh) {
        void refreshChoices(direction)
      }
    } else if (event.key === 'Escape') {
      event.preventDefault()
      showDirectionInput = false
      directionGuidance = ''
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if ui.actionChoicesLoading || refreshing}
  <div class="text-muted-foreground flex items-center justify-center gap-2 py-4">
    <Loader2 class="h-4 w-4 animate-spin" />
    <span class="text-sm">Generating options...</span>
  </div>
{:else if ui.actionChoices.length > 0 || canRefresh}
  <div
    class="border-border border-l-muted-foreground/20 mt-3 space-y-2 rounded-lg border border-l-4 p-3 shadow-sm sm:mt-4 sm:p-4 {story.currentBgImage
      ? 'bg-card/60 backdrop-blur-md'
      : 'bg-card'}"
  >
    <div class="text-muted-foreground mb-2 flex items-center gap-2 text-xs tracking-wide uppercase">
      <span>What do you do?</span>
      {#if ui.actionChoices.length > 0}
        <span class="text-muted-foreground/60 hidden sm:inline"
          >(Press 1-{ui.actionChoices.length} to quick select)</span
        >
      {/if}

      <div class="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          class={cn(
            'hover:bg-secondary/80 hover:text-foreground rounded-md p-1.5 transition-all duration-150 active:scale-90 disabled:pointer-events-none disabled:opacity-50',
            showDirectionInput ? 'text-primary hover:text-primary' : 'text-muted-foreground',
          )}
          onclick={toggleDirectionInput}
          disabled={!canRefresh}
          title="Regenerate options with a direction"
          aria-label="Regenerate options with a direction"
          aria-expanded={showDirectionInput}
        >
          <Compass class="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          class="text-muted-foreground hover:bg-secondary/80 hover:text-foreground rounded-md p-1.5 transition-all duration-150 active:scale-90 disabled:pointer-events-none disabled:opacity-50"
          onclick={() => void refreshChoices()}
          disabled={!canRefresh}
          title="Regenerate options"
          aria-label="Regenerate options"
        >
          <RefreshCw class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>

    {#if showDirectionInput}
      <div
        transition:slide={{ duration: 150 }}
        class="border-border/60 bg-background/40 flex items-center gap-1.5 rounded-md border p-1.5"
      >
        <Input
          bind:ref={directionInputRef}
          bind:value={directionGuidance}
          onkeydown={handleDirectionKeydown}
          placeholder="Steer the options… e.g. be more aggressive"
          class="border-input bg-background focus-visible:border-ring h-8 flex-1 rounded-r-none border-y-0 border-r-0 border-l px-2 text-xs normal-case shadow-none focus-visible:ring-0"
          disabled={!canRefresh}
          aria-label="Direction guidance for regeneration"
        />
        <Button
          variant="secondary"
          size="sm"
          class="h-8 shrink-0 gap-1.5 rounded-l-none px-2.5 text-xs"
          onclick={() => {
            const direction = directionGuidance.trim()
            if (direction) void refreshChoices(direction)
          }}
          disabled={!canRefresh || !directionGuidance.trim()}
          title="Regenerate options with this direction (Enter)"
        >
          <Sparkles class="h-3 w-3" />
          <span class="hidden sm:inline">Regenerate</span>
        </Button>
      </div>
    {/if}

    {#each ui.actionChoices as choice, index (index)}
      {@const Icon = typeIcons[choice.type]}
      <Button
        variant="secondary"
        class={cn(
          'group relative flex h-auto min-h-13 w-full justify-start space-x-1 overflow-hidden px-3 py-3 transition-all duration-150 sm:px-4',
          'border-border/40 rounded-l-none border border-l-4',
          'bg-secondary/30 hover:bg-secondary/60',
          typeStyles[choice.type],
        )}
        onclick={() => handleChoiceClick(choice)}
      >
        <span
          class="bg-background/50 text-muted-foreground group-hover:bg-background group-hover:text-foreground flex h-6 w-6 shrink-0
                     items-center justify-center rounded font-mono text-sm"
        >
          {index + 1}
        </span>
        <Icon class="text-muted-foreground group-hover:text-foreground h-4 w-4 shrink-0" />
        <span
          class="text-foreground text-left text-sm wrap-break-word whitespace-normal sm:text-base"
        >
          {choice.text}
        </span>
      </Button>
    {/each}
  </div>
{/if}
