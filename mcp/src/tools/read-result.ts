import { default as Database } from 'better-sqlite3'
import { type ToolCallback } from '@modelcontextprotocol/sdk/server/mcp.js'

import { DatabaseOpenError, withDb, type DatabaseHandle } from '../db/connection.js'
import { ToolInputError, VaultDataError } from '../domain/errors.js'
import type {
  EntryType,
  VaultCharacter,
  VaultLorebook,
  VaultLorebookEntry,
  VaultScenario,
} from '../domain/types.js'
import type { ServerContext } from '../server.js'

type CountRow = { readonly count: number }
type ToolResult = Awaited<ReturnType<ToolCallback>>

let warnedAboutToolEnforcedReadonly = false

function toolSuccess(payload: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(payload) }] }
}

function toolError(error: unknown): ToolResult {
  if (error instanceof Database.SqliteError && error.code === 'SQLITE_BUSY') {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error:
              'The vault database is busy — the Aventuras app may be writing to it right now and the 30 second wait was exceeded. Retry the tool in a moment.',
          }),
        },
      ],
      isError: true,
    }
  }

  const message =
    error instanceof ToolInputError ||
    error instanceof VaultDataError ||
    error instanceof Database.SqliteError
      ? error.message
      : error instanceof Error
        ? error.message
        : 'Unexpected tool failure.'
  return { content: [{ type: 'text', text: JSON.stringify({ error: message }) }], isError: true }
}

export function runTool<T>(ctx: ServerContext, work: (db: DatabaseHandle) => T): ToolResult {
  try {
    if (!ctx.readOnly) {
      return toolSuccess(withDb({ dbPath: ctx.dbPath }, work))
    }
    try {
      return toolSuccess(withDb({ dbPath: ctx.dbPath, readOnlyAttempt: true }, work))
    } catch (error) {
      if (!(error instanceof DatabaseOpenError) || error.code !== 'SQLITE_CANTOPEN') {
        throw error
      }
      // WAL sidecars absent: read-only is enforced at the tool layer; per-call re-warning floods stderr.
      if (!warnedAboutToolEnforcedReadonly) {
        console.warn('WAL sidecars are missing; read-only is enforced at the tool layer.')
        warnedAboutToolEnforcedReadonly = true
      }
      return toolSuccess(withDb({ dbPath: ctx.dbPath }, work))
    }
  } catch (error) {
    return toolError(error)
  }
}

export const runReadTool = runTool

export function truncate(value: string | null, limit = 200): string | null {
  return value === null ? null : value.slice(0, limit)
}

export function characterSummary(character: VaultCharacter) {
  return {
    id: character.id,
    name: character.name,
    tags: character.tags,
    favorite: character.favorite,
    description: truncate(character.description),
    traitCount: character.traits.length,
  }
}

function entryBreakdown(
  entries: readonly VaultLorebookEntry[],
): Partial<Record<EntryType, number>> {
  const breakdown: Partial<Record<EntryType, number>> = {}
  for (const entry of entries) {
    breakdown[entry.type] = (breakdown[entry.type] ?? 0) + 1
  }
  return breakdown
}

export function lorebookSummary(lorebook: VaultLorebook) {
  return {
    id: lorebook.id,
    name: lorebook.name,
    tags: lorebook.tags,
    favorite: lorebook.favorite,
    description: truncate(lorebook.description),
    entryCount: lorebook.entries.length,
    entryBreakdown: entryBreakdown(lorebook.entries),
  }
}

export function scenarioSummary(scenario: VaultScenario) {
  return {
    id: scenario.id,
    name: scenario.name,
    tags: scenario.tags,
    favorite: scenario.favorite,
    settingSeed: truncate(scenario.settingSeed),
    npcCount: scenario.npcs.length,
  }
}

export function count(db: DatabaseHandle, sql: string): number {
  return db.prepare<[], CountRow>(sql).get()?.count ?? 0
}
