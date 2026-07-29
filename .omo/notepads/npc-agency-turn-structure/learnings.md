# Learnings — npc-agency-turn-structure

Conventions, patterns, and successful approaches discovered during work on this plan.

_Auto-scaffolded by /start-work. Append new entries below - never overwrite._

---

## [ts] T3

- `buildExtendedClassificationSchema` re-derives `changes` with `.extend`, so new base fields such as `innerState` survive only when they are present on `characterUpdateSchema`; the composition test covers this seam with an inline runtime variable.
- Cancellation flows from `ClassificationPhase`'s `abortSignal` through `AIService.classifyResponse` and `ClassifierService.classify` to `generateStructured`'s `signal` option, which maps to the SDK `abortSignal`.

## [ts] T1

- `mapCharacter` needs an explicit null fallback for newly added JSON columns because legacy rows otherwise expose `undefined` rather than the persisted contract's `null`.
- A node-environment Vitest fake for `@tauri-apps/plugin-sql` can model the character INSERT, npc_state-only UPDATE, and branch SELECT paths to exercise add/update/map together without a Tauri runtime or filesystem database.
- The dynamic `updateCharacter` SET accumulator must receive `npc_state` before its empty-set return guard so an inner-state-only update reaches SQLite.

## [ts] T2

- `src/lib/utils/` house style: camelCase filenames, named exports only, no default exports, semicolons, JSDoc `/** */` module/function docs, co-located `x.test.ts` using `describe/it/expect` from vitest.
- `EntryMetadata` rides the existing `story_entries.metadata` JSON channel: `JSON.stringify` on insert (database.ts:625) and `JSON.parse` on read (database.ts:2663 via `mapStoryEntry`) — optional metadata fields persist with ZERO migration.
- `StoryEntry.metadata` is typed `EntryMetadata | null` (never undefined); `mapStoryEntry` returns null for absent metadata. Tests should use null, and runtime guards (`metadata?.actionType`) cover both.
- i18n-safe sentinel detection: typing the predicate as `Pick<StoryEntry, 'type' | 'metadata'>` makes content-match impossible at compile time — stronger than a runtime "don't read content" convention.
- `npm run check` (svelte-check) is stricter than vitest's transform-only type handling: undefined-literal assignments surface there, run it even when scoped tests pass.

## [ts] T7

- `buildAdventurePriming` (NarrativeService.ts, private) is pure string construction; the priming message is prepended to the user prompt on EVERY generation (`${primingMessage}\n\n${userPrompt}` in stream :307 and generate :363), so its assertions land on every call — startup-only wording ("Begin when I take my first action") is therefore wrong and must be call-neutral.
- Cheapest test seam: `NarrativeService`'s constructor takes no configuration, so tests do `new NarrativeService()` (same as `ServiceFactory.createNarrativeService`) and reach private methods through a typed view (`as unknown as { buildAdventurePriming: ... }`) — no I/O runs.
- The NarrativeService import graph pulls heavy module-scope boundaries transitively (`../sdk/generate` -> `$lib/stores/settings.svelte` and `$lib/stores/debug.svelte`; `$lib/services/context` -> `$lib/services/database` singleton). `DatabaseService` construction is lazy (no import side effects), but mocking `settings.svelte`, `debug.svelte`, and `database` with `vi.mock` before the static import (house precedent: wizardStore.test.ts, npcState.test.ts) keeps test collection at ~300ms with zero Tauri/WASM loading.
- D3 priming wording locked (both pov branches, semantically aligned with T6 template rewrite): "Control all NPCs and the environment - they pursue their own agendas and act on their own initiative" + "Bring NPCs to life fully: you may freely show their actions, dialogue, thoughts, and emotions"; protagonist ban sentences kept byte-identical per branch.

## [ts] T9

- Sentinel handling is metadata-only: `sentinelKind(lastUserAction)` switches the NarrativeService footer, while `isSentinelAction(entry)` removes only serialized sentinel action entries from summary, retrieval, and image-generation LLM input.
- Chapter-analysis message labels preserve their original entry positions by mapping with the source index before dropping sentinel text; subsequent narration remains visible as the sentinel beat's payoff.
- The image-generation chat-history expression is embedded in ActionInput's classification-complete block, so its regression test evaluates that production serialization chain with realistic entries rather than duplicating a local formatter.

## [ts] T6

- `templateEngine.render` uses LiquidJS with `strictVariables: false`, so the narrative templates can safely branch on an omitted `actionType` and inject an omitted `npcStateBlock` as an empty value; tests must still pass explicitly supplied values for deterministic matrix coverage.
- The `actionType` world-resolution branch must remain a string-equality condition for only `continue`, `wait`, and `time`; an empty or `do` action uses the normal turn-shaped continuation.
- A real-engine matrix of five POV/tense profiles × five action types × two NPC-state variants is 50 renders; two additional minimal-context renders lock the no-crash optional-variable behavior.

## [ts] T10

- `countTokens` is directly importable from `$lib/services/tokenizer`; it only wraps `gpt-tokenizer` plus the project logger, so the real token budget can be enforced without pulling the story store graph.
- `WorldStateDelta.classificationResult` is intentionally only `Record<string, unknown>`; no typed `scene.presentCharacterNames` field exists in the delta contract. The narrative seam safely parses that optional persisted shape from the most recent narration only and falls back to active non-self NPCs ranked by `npcState.updatedAt` whenever it is absent or malformed.

## [ts] T4

- `applyClassificationResult` can persist an inner-state-only classifier update because `database.updateCharacter` already recognizes `npcState` before its empty-SET guard; merging it into `changes` keeps the existing COW ownership path intact.
- Batch chapter classification must construct a sanitized result before invoking its callback: batch text describes old history, so its `innerState` cannot be allowed to overwrite live NPC state even though state tracking is disabled for that path.
- Filtering `isSentinelAction` immediately before chapter-text serialization removes only semantic sentinel actions while retaining their following narration for classifier context.

## [ts] T5

- The rollback undo writer is `RollbackService.restoreUpdatedEntities` (`src/lib/services/rollbackService.ts:196`); its character `database.updateCharacter` call must preserve key absence with an `'npcState' in charBefore` guard, so old persisted deltas do not clear newer NPC state.
- Snapshot capture at `story.svelte.ts:1997-2006` must normalize a missing current `npcState` to `null`, while the delta type remains optional for backward compatibility with pre-migration JSON.

## [ts] T8

- Sentinel selector entries are submit-only: keep the input action state narrowed to `do|say|think|story|free`, while selector rendering includes the sentinel choices and routes them directly to `submitNonAction`.
- Retry persistence uses `ActionInputType`, so its union must include all sentinel kinds; otherwise a metadata-correct backup cannot type-check without an unsafe assertion.
- `sentinelKind({ type: 'user_action', metadata: { actionType } })` safely identifies backup kinds for both input-echo suppression and retry replay without content matching or translation.
