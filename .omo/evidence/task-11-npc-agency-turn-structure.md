# T11 — NPC Agency Turn Structure: Closeout Evidence

End-to-end integration proof + degradation documentation + persistence/sync/pack citations + docs.
All ten implementation todos (T1–T10) are committed; this task adds the integration test, docs,
release note, README test-line fix, and this evidence. No features added; `mcp/`, the mappers
(accepted drop), migration 020, custom-prompt storage, `buildPrompts` internals, `narrative.ts`,
and `variables.ts` were NOT modified.

Integration test: `src/lib/services/npcState-integration.test.ts` — **8 tests, all passing**,
exercising the REAL `ContextBuilder` + `templateEngine` + shipped `storyTemplates` (only service
boundaries mocked: settings/database/log/sdk).

---

## 1. Rendered system prompts (fake story: 3 NPC states + `continue`)

Cast: `Mara` (goal "Hold the harbor", plan "Bar the gate at dusk"), `Rook` (goal "Smuggle the
relic", emotion "restless"), `Sable` (goal "Settle the debt", plan "Confront Mara"), plus
protagonist `Rowan` (`relationship: 'self'`, correctly excluded). Block built by the real
`buildNpcStateBlock`, injected via `new ContextBuilder().add({ npcStateBlock, actionType, … })`,
rendered through the real `templateEngine.render(template.content, ctx)`.

### adventure / actionType="continue" → WORLD-RESOLVE turn

```
<response_instruction>
WORLD-RESOLVE TURN:
The protagonist takes no action this beat. Resolve the world instead of inventing one for them:
1. Advance NPC agendas and execute DUE or IMMINENT plans from [NPC CURRENT STATE], on-screen or off-screen
2. Move the environment, relationships, or pressure through concrete developments
3. When it serves the cadence, let NPCs act with or against each other while the protagonist witnesses the result
4. End at a renewed opening for player action, not a direct question

CRITICAL VOICE RULES:
- Use THIRD PERSON. Refer to the protagonist as "Rowan" or "they/them".
- Do NOT use "you" to address the protagonist.
- You are the NARRATOR describing what happens, not the protagonist themselves.
- NEVER write the protagonist's dialogue, thoughts, or decisions.

End with a natural opening for action, not a direct question.
</response_instruction>
```

### creative-writing / actionType="continue" → WORLD-RESOLVE turn

```
<response_instruction>
WORLD-RESOLVE TURN:
The author has directed no new protagonist action this beat. Resolve the world without turning the author into a character or inventing a protagonist decision:
1. Advance NPC agendas and execute DUE or IMMINENT plans from [NPC CURRENT STATE], on-screen or off-screen
2. Move the environment, relationships, or pressure through concrete developments
3. When it serves the cadence, let NPCs act with or against each other while the protagonist witnesses the result
4. End at a renewed narrative opening for the author, not a direct question

STYLE:
- Use THIRD PERSON for all characters. Refer to the protagonist as "Rowan".
- Do not invent a new protagonist action, dialogue, decision, or inner thought without an author direction.
- Write vivid, engaging prose.

End at a natural narrative beat.
</response_instruction>
```

### Injected `[NPC CURRENT STATE]` block (carried in BOTH modes; full block shown via opt-in render)

```
[NPC CURRENT STATE]
Dramatize these ongoing states through action, dialogue, and (freely) NPC interiority. Execute DUE plans this beat; reschedule if the player deviated — never force.
• Mara: goal — Hold the harbor | feeling — watchful | plan — Bar the gate at dusk (trigger none)
• Rook: goal — Smuggle the relic | feeling — restless | plan — Inspect the lighthouse (trigger none)
• Sable: goal — Settle the debt | feeling — watchful | plan — Confront Mara (trigger none)
```

The integration test asserts `• Mara:`, `• Rook:`, `• Sable:` present and `• Rowan:` absent for
BOTH template IDs (the bullet lines exist only in the injected block, never in template prose).

### actionType="do" → default turn-shaped branch (no WORLD-RESOLVE), block still injected

adventure:
```
Respond to the player's action with a turn-shaped narrative continuation:
1. Show the immediate results of their action through sensory detail
2. Let NPCs react, pursue their agendas, and act on their own initiative
3. Advance any DUE or IMMINENT plan, rescheduling it if the player's action changed its conditions
4. Create new tension, opportunity, or discovery
```
creative-writing:
```
Write prose based on the author's direction with a turn-shaped continuation:
1. Bring the scene to life with sensory detail
2. Write dialogue, actions, and thoughts for characters as directed, then let NPC agendas act on their own initiative
3. Advance any DUE or IMMINENT plan, rescheduling it if the author's direction changed its conditions
4. Maintain consistent characterization
```
Both `do` renders contain `[NPC CURRENT STATE]` and none contain `WORLD-RESOLVE TURN:` (asserted).

---

## 2. Custom system prompt degradation (G9) — rendered

Production path: `buildPrompts` renders `customSystemPrompt` through the SAME engine with the SAME
ctx that carries `npcStateBlock` + `actionType` (`src/lib/services/ai/generation/NarrativeService.ts:611`
`const customPrompt = story?.settings?.customSystemPrompt`; `:613` `templateEngine.render(customPrompt,
ctx.getContext())`; `:614–618` throws ONLY when render returns null = a Liquid SYNTAX error, never for
unknown variables). Silent degradation is mechanical: `src/lib/services/templates/engine.ts:27`
`strictVariables: false`; `:48–55` `render` returns null only on a thrown error.

Legacy prompt (OMITS the new variables) — renders without error and WITHOUT the block:
```
You are a collaborative narrator.
Write vivid prose for Rowan.
Never address the reader directly.
```
(no `[NPC CURRENT STATE]`, no `WORLD-RESOLVE TURN:`, `{{ protagonistName }}` → `Rowan`).

Opt-in prompt (REFERENCES the variables) — receives them:
```
You are a collaborative narrator for Rowan.
Current action: continue.

[NPC CURRENT STATE]
Dramatize these ongoing states through action, dialogue, and (freely) NPC interiority. Execute DUE plans this beat; reschedule if the player deviated — never force.
• Mara: goal — Hold the harbor | feeling — watchful | plan — Bar the gate at dusk (trigger none)
• Rook: goal — Smuggle the relic | feeling — restless | plan — Inspect the lighthouse (trigger none)
• Sable: goal — Settle the debt | feeling — watchful | plan — Confront Mara (trigger none)
```

Editor-autocomplete registration exists: `src/lib/services/templates/variables.ts:217–222`
(`npcStateBlock`) and `:224–229` (`actionType`) in `RUNTIME_VARIABLES`.

---

## 3. Checkpoint create→restore carries npcState (citation-chain path)

No clean standalone checkpoint seam exists without a live DB, so the accepted evidence is the
mapper-level round-trip (proven by T1) plus the call chain:

- CREATE: `src/lib/stores/story.svelte.ts:3289–3339` `createCheckpoint` — `:3304`
  `charactersSnapshot: [...this.characters]` (WHOLE `Character` objects including `npcState`) →
  `database.createCheckpoint` (`src/lib/services/database.ts:1420`) — `:1437`
  `JSON.stringify(checkpoint.charactersSnapshot)` into the `characters_snapshot` column (whole
  object → `npcState` included).
- RESTORE: `database.ts:1461` `restoreCheckpoint` (deprecated; the current path
  `createBranchFromCheckpoint` in the story store routes through the same `addCharacter`) —
  `:1510–1514` iterates `charactersSnapshot` → `:1513` `await this.addCharacter(character)`.
- WRITE: `database.ts:864` `addCharacter` — `:891` `character.npcState ? JSON.stringify(character.npcState) : null`
  into the `npc_state` column.
- READ BACK: `database.ts:843` `getCharacters` / `:853` `getCharactersForBranch` → `:2693`
  `mapCharacter` — `:2710` `npcState: safeParseNpcState(row.npc_state)`.
- PROOF: T1 `src/lib/services/npcState.test.ts:124–131` — "round-trips an npcState JSON object
  through addCharacter and getCharactersForBranch" asserts `character.npcState` deep-equals the
  original. Because checkpoint create serializes the same whole objects and restore calls the same
  `addCharacter` (reads use the same `mapCharacter`), npcState round-trips through checkpoints.

Path taken: mapper-level citation chain + T1 round-trip (per the task's accepted alternative).

---

## 4. Network sync serializes npcState (citation)

`src/lib/services/sync.ts` `exportStoryToJson` — `:112` `database.getCharacters(storyId)` returns
the full mapped `Character[]` (each with `npcState` via `mapCharacter:2710`, proven by T1) →
`:128` assigned whole into `exportData.characters` → `:140` `return JSON.stringify(exportData)`.
This is WHOLE-OBJECT serialization with NO field whitelist, so `npcState` is included. The import
side rehydrates through `addCharacter` (same T1-proven mapper). No independent pure serializer seam
exists; the proof reduces to T1's mapper round-trip + `JSON.stringify` being whole-object.

---

## 5. packService startup + default-pack refresh (SUSPECTED item — verified TRUE)

- STARTUP CALL: `src/routes/+page.svelte:22` `await packService.initialize()` inside `onMount`,
  after `database.init()` (`:19`) and before `settings.init()` (`:25`).
- ONCE-PER-SESSION GUARD: `src/lib/services/packs/pack-service.ts:17` `private initialized = false`;
  `:28` `if (this.initialized) return`; `:71` `this.initialized = true`. Singleton (`:261`
  `export const packService = new PackService()`), so it runs once per app session.
- REFRESH PATH: `initialize()` `:69` calls `refreshDefaultPackTemplates` → `:211–240`. It is
  HASH-DRIVEN: `:218` `const newHash = await hashContent(template.content)`; `:219`
  `if (existing.contentHash !== newHash)`; `:220`
  `await database.setPackTemplateContent('default-pack', template.id, template.content)`.
- TRUTH RECORDED: Template CONTENT changes DO flow to the installed default pack. When T6 changed
  `narrative.ts` template content, its hash changed, so on the next startup the installed
  `default-pack` template is overwritten with the new content. No seed-version bump is needed — the
  content-hash comparison is the trigger. Therefore NO STOP condition: the narrative turn-shape and
  `npcStateBlock`/`actionType` changes ship to default-pack users on upgrade.
- SCOPE: `refreshDefaultPackTemplates` hardcodes `'default-pack'`; custom packs (`createPack`
  `:104–128`) seed once from `PROMPT_TEMPLATES` and are NEVER auto-updated. Story-level
  `customSystemPrompt` lives in story settings and is never touched by packService. This is exactly
  what the README "Upgrading" note states.

---

## 6. Docs changes (diff summary)

`src/lib/components/settings/tabs/story-settings.svelte`:
- `KNOWN_VARIABLES` (was `:13–38`) now includes `'npcStateBlock'` and `'actionType'` — the editor
  no longer flags them as "Unknown variables (will render empty)".
- `VARIABLE_REFERENCE` gains a new group **"NPC Agency & Turns"** listing `{{ npcStateBlock }}`
  ("Budgeted current-state briefing for active NPCs (goal, feeling, plan, trigger)") and
  `{{ actionType }}` ("Semantic type of the latest player action ('do', 'continue', 'wait', 'time', …)").
- Tips list gains a silent-degradation note: custom prompts omitting the variables "degrade silently
  rather than erroring"; default pack templates inject both automatically. (Literal `{{ }}` rendered
  via backtick-literal expressions to avoid Svelte markup parsing, matching the existing pattern.)

`README.md`:
- Scripts list: added ``- `test`: Run the Vitest test suite once (`vitest run`)`` and
  ``- `test:watch`: Run Vitest in watch mode``.
- Tests section (was "No test suite is currently configured" + TODO at :161–165): replaced with
  accurate Vitest usage (`npm run test`, `npm run test:watch`).
- New **"## Upgrading"** section (after Installation): default-pack templates auto-refresh on
  upgrade (unsaved default-pack edits reset); custom packs and story-level custom prompts are never
  modified; custom prompts can opt in to `{{ npcStateBlock }}` / `{{ actionType }}` and degrade
  silently when omitting them. (No `CHANGELOG.md` and no `docs/` exist — checked.)

---

## 7. Gates — ALL exit 0

```
$ npm run check
svelte-check found 0 errors and 0 warnings          → CHECK_EXIT=0

$ npm run lint
✖ 195 problems (0 errors, 195 warnings)             → LINT_EXIT=0
  (195 = pre-existing boundaries/dependencies warnings; 0 errors)

$ npm run test
Test Files  22 passed (22)
     Tests  248 passed (248)                        → TEST_EXIT=0
  (240 baseline + 8 new in npcState-integration.test.ts)

$ npm run build
✓ built in 22.66s — adapter-static, Wrote site to "build", ✔ done
                                                     → BUILD_EXIT=0
```

The only files touched by this task: `src/lib/services/npcState-integration.test.ts` (new),
`src/lib/components/settings/tabs/story-settings.svelte` (docs/help), `README.md` (docs), plus this
evidence file and the notepad. No foreign workstream files were edited; no foreign test/lint breakage
was observed (full suite green).
