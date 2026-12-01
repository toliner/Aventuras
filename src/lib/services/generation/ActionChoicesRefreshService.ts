/**
 * ActionChoicesRefreshService - Handles manual action choices refresh logic.
 * Coordinates action choices regeneration and optional translation for adventure mode.
 * Supports an optional player-provided direction to steer the regenerated choices.
 */

import type { StoryEntry, Entry, TranslationSettings } from '#lib/types/index.ts'
import type { ActionChoice } from '#lib/services/ai/sdk/schemas/index.ts'
import type {
  PromptContext,
  PostWorldState,
  PostGenerationDependencies,
} from './phases/PostGenerationPhase'
import { TranslationService } from '#lib/services/ai/utils/TranslationService.ts'
import { createLogger } from '#lib/log.ts'

const log = createLogger('ActionChoicesRefreshService')

export interface ActionChoicesRefreshInput {
  storyId: string
  entries: StoryEntry[]
  worldState: PostWorldState
  lorebookEntries: Entry[]
  promptContext: PromptContext
  directionGuidance?: string
  translationSettings: TranslationSettings
}

export type ActionChoicesRefreshDependencies = Pick<
  PostGenerationDependencies,
  'generateActionChoices' | 'translateActionChoices'
>

export interface ActionChoicesRefreshResult {
  choices: ActionChoice[]
  translated: boolean
}

export class ActionChoicesRefreshService {
  private deps: ActionChoicesRefreshDependencies

  constructor(deps: ActionChoicesRefreshDependencies) {
    this.deps = deps
  }

  /**
   * Refresh action choices for adventure mode.
   * Returns an empty array if not in adventure mode or there is no narration to react to.
   */
  async refresh(input: ActionChoicesRefreshInput): Promise<ActionChoicesRefreshResult> {
    const {
      storyId,
      entries,
      worldState,
      lorebookEntries,
      promptContext,
      directionGuidance,
      translationSettings,
    } = input

    // Action choices react to the latest narration
    const lastNarration = entries.findLast((e) => e.type === 'narration')

    if (promptContext.mode !== 'adventure' || !lastNarration) {
      log('Skipping refresh', { mode: promptContext.mode, hasNarration: !!lastNarration })
      return { choices: [], translated: false }
    }

    const result = await this.deps.generateActionChoices(
      entries,
      worldState,
      lastNarration.content,
      lorebookEntries,
      promptContext,
      promptContext.pov,
      storyId,
      undefined,
      directionGuidance,
    )

    // Translate if enabled
    let finalChoices = result.choices
    let translated = false

    if (TranslationService.shouldTranslate(translationSettings)) {
      try {
        const translation = await this.deps.translateActionChoices(
          result.choices,
          translationSettings.targetLanguage,
          storyId,
        )
        finalChoices = translation.items
        translated = !translation.failure
        if (translated) log('Action choices translated')
        else log('Action choices translation failed (non-fatal):', translation.failure)
      } catch (error) {
        log('Action choices translation failed (non-fatal):', error)
      }
    }

    const trimmedDirection = directionGuidance?.trim()
    log('Action choices refreshed', {
      count: finalChoices.length,
      translated,
      directionGuidance: trimmedDirection ? `"${trimmedDirection}"` : null,
    })
    return { choices: finalChoices, translated }
  }
}
