# Learnings — external-vault-access

Conventions, patterns, and successful approaches discovered during work on this plan.

_Auto-scaffolded by /start-work. Append new entries below - never overwrite._

---

## [2026-07-29T20:38:12Z] Task: T1 scaffold
- better-sqlite3: npm 11 reported its install script as pending approval, but the installed prebuilt binding loaded successfully on Node 24 (); no node-gyp source build ran and no toolchain materialization was needed.
- Hygiene boundary: package-local lint passed; root lint output contained no  path, and root format left  and  unchanged via .
- Installed mcp tools: , , , , , , .

## [2026-07-29T20:38:34Z] Task: T1 scaffold correction
- better-sqlite3: npm 11 reported its install script as pending approval, but the installed prebuilt binding load-tested successfully on Node 24 with ; no node-gyp source build ran and no toolchain materialization was needed.
- Hygiene boundary: package-local lint passed; root lint output contained no mcp path, and root format left mcp/dist/ and mcp/node_modules/ unchanged via .prettierignore.
- Installed mcp tools: @modelcontextprotocol/sdk 1.30.0, better-sqlite3 12.11.1, zod 3.25.76, typescript 5.6.3, vitest 3.2.7, eslint 9.39.5, typescript-eslint 8.65.0.

## [2026-07-29T20:38:44Z] Task: T1 scaffold final correction
- better-sqlite3: npm 11 reported its install script as pending approval, but the installed prebuilt binding load-tested successfully on Node 24 and printed better-sqlite3 OK; no node-gyp source build ran and no toolchain materialization was needed.
- Hygiene boundary: package-local lint passed; root lint output contained no mcp path, and root format left mcp/dist/ and mcp/node_modules/ unchanged via .prettierignore.
- Installed mcp tools: @modelcontextprotocol/sdk 1.30.0, better-sqlite3 12.11.1, zod 3.25.76, typescript 5.6.3, vitest 3.2.7, eslint 9.39.5, typescript-eslint 8.65.0.

## [2026-07-29T20:46:07Z] Task: T2 watcher
- TagStore.load() short-circuits on isLoaded, then calls ensureTagsMigrated(), getVaultTags(), and sets isLoaded; reload mirrors those assignments without the guard.
- VaultPanel watcher snapshots showCharForm, editingCharacter, editingLorebook, editingScenarioId, showVaultAssistant, showDiscoveryModal, showTagManager, exportEntity, importDialogOpen, and showCreatePackDialog from its local state (lines 86-116 before watcher insertion).
- database.rawQuery() returns { columns, rows } for SELECT; the fingerprint comes from rows[0], while vault_tags has created_at but no updated_at.

## [2026-07-29T21:10:48Z] Task: T3 discovery+connection
- Fixture migration timing was approximately 1.6–1.8 seconds per fresh database on this host while applying all 35 filename-sorted migrations; per-test temporary directories are removed in `afterEach`.
- WAL fallback observation: better-sqlite3/SQLite can open a readonly WAL database after a clean close with deleted sidecars and recreates sidecars when the directory is writable. `openForMode` records sidecar absence before the readonly attempt and chooses tool-layer enforcement for that unsafe state; `SQLITE_CANTOPEN` remains the fallback for a failed attempt.
- Argument parsing exposes `parseArgsInternal` as the non-exiting malformed-input seam and keeps `parseArgs` as the stderr/process-exit boundary; explicit `--db` takes precedence over `AVENTURAS_DB`.

## [ts] Task: T4 repositories
- The app's row mappers preserve legacy `visual_descriptors` arrays through the exact category-map and regex migration; the MCP mapper wraps malformed JSON as `VaultDataError` with entity id and column.
- better-sqlite3 transaction typings attach row results to `prepare<BindParameters, Result>()`; RMW helpers must run the re-SELECT and UPDATE inside `.immediate(...)` to avoid deferred read-to-write lock upgrades and stale JSON writes.
- `TAG_PALETTE` is the 42-color sequence in `ColorPicker.svelte:18-68`; registry insertion uses input-order round-robin color selection with `INSERT OR IGNORE` on `(name, type)`.

## [ts] Task: T4 fix — provenance + merge
- Lorebook is an MCP-created vault entity too: its source union and row mapper must preserve `'mcp'` rather than collapse it to the app fallback `'import'`; raw-SQL plus repository-readback assertions catch the destructive mapping boundary.
- Entry merges must target `Math.min(...indices)`, not caller order, so reversed inputs preserve intervening entries at their original relative positions.

## [ts] Task: T5 server shell
- SDK 1.30.0 exposes `McpServer.registerTool()` from `@modelcontextprotocol/sdk/server/mcp.js`; `InMemoryTransport.createLinkedPair()` is exported by `@modelcontextprotocol/sdk/inMemory.js` through the package `./*` exports map.
- The stdio framing test successfully used protocol version `2025-03-26` (the SDK's `DEFAULT_NEGOTIATED_PROTOCOL_VERSION`; `LATEST_PROTOCOL_VERSION` is `2025-11-25`).
- Zero-field raw Zod input shapes require JSON-RPC `arguments: {}`; omitting `arguments` produces SDK error `-32602` before a handler runs. Stdio framing must keep diagnostics on stderr, parse every non-empty stdout line, and retain the child after malformed input so a subsequent tools/list response proves recovery.

## [ts] Task: T6 entity write tools
- MCP SDK input-schema failures arrive at the client as `isError: true` before the tool callback runs, so a missing required `name` cannot mutate the vault.
- Five `Promise.all` NPC appends retained every NPC: the repository's `.immediate(...)` read-modify-write transaction serializes the JSON-array writes across per-call database connections.
- Update metadata must be derived from the fetched entity: `stampUpdate({ ...(existing.metadata ?? {}), ...providedMetadata })` preserves `createdBy` while adding `lastEditedBy` and user-supplied keys.

## [2026-07-30T07:55:00Z] Task: T6 entity write tools
- Entity write tools split across entities.ts facade + entities-inputs.ts (zod shapes w/ verbatim app .describe text) + entity-character.ts + entity-scenario.ts; tests split into entities.test.ts + entities-concurrency.test.ts + shared entities.test-support.ts (harness + raw-SQL helpers; NOT a *.test.ts so vitest does not collect it as a suite).
- runReadTool renamed to runTool with `export const runReadTool = runTool` alias (read.ts untouched).
- SDK zod validation failures surface as callTool result.isError=true (no exception) — assertable directly; metadata merges preserve createdBy and add lastEditedBy on every update (T4 updatePartial always sets metadata+updated_at).
- RW T6 registry = 22 tools (13 read + 9 entity); T7 must land the final 29/13 assertion.

## [ts] Task: T7 lorebook write tools
- Lorebook create metadata needs the full empty-book invariant (`format`, `totalEntries`, and all six entry-breakdown zeros) before adding `stampCreate`; update and entry mutations narrow the arbitrary JSON metadata record only at the stamped metadata seam.
- `mergeEntries` owns distinct/range validation and replaces at `Math.min(...indices)`; tests must capture raw entries after merge but before the requested delete to assert that positional contract.
- The final registry is 29 RW / 13 RO. The pre-T7 T6 integration expectation must use `RW_TOOL_NAMES` rather than its historical 22-tool entity subset.
