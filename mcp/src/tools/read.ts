import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { ToolInputError } from '../domain/errors.js'
import {
  characterRepository,
  listTags,
  lorebookRepository,
  scenarioRepository,
} from '../domain/repositories.js'
import type { ServerContext } from '../server.js'
import {
  characterSummary,
  count,
  lorebookSummary,
  runReadTool,
  scenarioSummary,
  truncate,
} from './read-result.js'

const readOnlyAnnotations = { readOnlyHint: true } as const
const vaultTypeSchema = z.enum(['character', 'lorebook', 'scenario'])
const limitSchema = z.number().int().positive().optional()

// Mirrors src/lib/services/ai/sdk/tools/lorebook.ts:647-712 and schemas/lorebook.ts:103-120.
export function registerReadTools(
  server: McpServer,
  ctx: ServerContext,
  serverVersion: string,
): void {
  server.registerTool(
    'list_characters',
    {
      title: 'List characters',
      description: 'List vault characters with compact summaries.',
      inputSchema: {},
      annotations: readOnlyAnnotations,
    },
    () =>
      runReadTool(ctx, (db) => {
        const characters = characterRepository.list(db)
        return { characters: characters.map(characterSummary), total: characters.length }
      }),
  )

  server.registerTool(
    'read_character',
    {
      title: 'Read character',
      description: 'Read one full character by id.',
      inputSchema: { characterId: z.string().min(1) },
      annotations: readOnlyAnnotations,
    },
    ({ characterId }) =>
      runReadTool(ctx, (db) => {
        const character = characterRepository.getById(db, characterId)
        return character === null
          ? { found: false, error: `Character with ID "${characterId}" was not found.` }
          : { found: true, character }
      }),
  )

  server.registerTool(
    'search_characters',
    {
      title: 'Search characters',
      description: 'Search vault characters by name, description, or tags.',
      inputSchema: { query: z.string().min(1), limit: limitSchema },
      annotations: readOnlyAnnotations,
    },
    ({ query, limit }) =>
      runReadTool(ctx, (db) => {
        const characters = characterRepository.search(db, query, limit ?? 20)
        return { characters: characters.map(characterSummary), total: characters.length }
      }),
  )

  server.registerTool(
    'list_lorebooks',
    {
      title: 'List lorebooks',
      description: 'List lorebooks with entry totals and type breakdowns.',
      inputSchema: {},
      annotations: readOnlyAnnotations,
    },
    () =>
      runReadTool(ctx, (db) => {
        const lorebooks = lorebookRepository.list(db)
        return { lorebooks: lorebooks.map(lorebookSummary), total: lorebooks.length }
      }),
  )

  server.registerTool(
    'read_lorebook_summary',
    {
      title: 'Read lorebook summary',
      description: 'Read lorebook metadata and entry names without full descriptions.',
      inputSchema: { lorebookId: z.string().min(1) },
      annotations: readOnlyAnnotations,
    },
    ({ lorebookId }) =>
      runReadTool(ctx, (db) => {
        const lorebook = lorebookRepository.getById(db, lorebookId)
        return lorebook === null
          ? { found: false, error: `Lorebook with ID "${lorebookId}" was not found.` }
          : {
              found: true,
              lorebook: {
                id: lorebook.id,
                name: lorebook.name,
                description: lorebook.description,
                tags: lorebook.tags,
                favorite: lorebook.favorite,
                source: lorebook.source,
                entryCount: lorebook.entries.length,
                entries: lorebook.entries.map((entry, index) => ({
                  index,
                  name: entry.name,
                  type: entry.type,
                  keywords: entry.keywords,
                  injectionMode: entry.injectionMode,
                })),
              },
            }
      }),
  )

  server.registerTool(
    'list_entries',
    {
      title: 'List lorebook entries',
      description: 'List indexed entries with descriptions truncated to 200 characters.',
      inputSchema: { lorebookId: z.string().min(1) },
      annotations: readOnlyAnnotations,
    },
    ({ lorebookId }) =>
      runReadTool(ctx, (db) => {
        const lorebook = lorebookRepository.getById(db, lorebookId)
        if (lorebook === null) {
          return {
            found: false,
            error: `Lorebook with ID "${lorebookId}" was not found.`,
            entries: [],
            total: 0,
          }
        }
        return {
          found: true,
          entries: lorebook.entries.map((entry, index) => ({
            index,
            name: entry.name,
            type: entry.type,
            description: truncate(entry.description) ?? '',
            keywords: entry.keywords,
            injectionMode: entry.injectionMode,
            priority: entry.priority,
          })),
          total: lorebook.entries.length,
        }
      }),
  )

  server.registerTool(
    'read_entry',
    {
      title: 'Read lorebook entry',
      description: 'Read a full lorebook entry by its zero-based index.',
      inputSchema: { lorebookId: z.string().min(1), index: z.number().int().nonnegative() },
      annotations: readOnlyAnnotations,
    },
    ({ lorebookId, index }) =>
      runReadTool(ctx, (db) => {
        const lorebook = lorebookRepository.getById(db, lorebookId)
        if (lorebook === null) {
          return { found: false, error: `Lorebook with ID "${lorebookId}" was not found.` }
        }
        const entry = lorebook.entries[index]
        if (entry === undefined) {
          throw new ToolInputError(
            `Entry index ${index} is out of range for lorebook ${lorebookId}.`,
          )
        }
        return { found: true, index, entry }
      }),
  )

  server.registerTool(
    'search_lorebooks',
    {
      title: 'Search lorebooks',
      description: 'Search lorebooks by name, description, or tags.',
      inputSchema: { query: z.string().min(1), limit: limitSchema },
      annotations: readOnlyAnnotations,
    },
    ({ query, limit }) =>
      runReadTool(ctx, (db) => {
        const lorebooks = lorebookRepository.search(db, query, limit ?? 20)
        return { lorebooks: lorebooks.map(lorebookSummary), total: lorebooks.length }
      }),
  )

  server.registerTool(
    'list_scenarios',
    {
      title: 'List scenarios',
      description: 'List vault scenarios with compact summaries.',
      inputSchema: {},
      annotations: readOnlyAnnotations,
    },
    () =>
      runReadTool(ctx, (db) => {
        const scenarios = scenarioRepository.list(db)
        return { scenarios: scenarios.map(scenarioSummary), total: scenarios.length }
      }),
  )

  server.registerTool(
    'read_scenario',
    {
      title: 'Read scenario',
      description: 'Read one full scenario by id.',
      inputSchema: { scenarioId: z.string().min(1) },
      annotations: readOnlyAnnotations,
    },
    ({ scenarioId }) =>
      runReadTool(ctx, (db) => {
        const scenario = scenarioRepository.getById(db, scenarioId)
        return scenario === null
          ? { found: false, error: `Scenario with ID "${scenarioId}" was not found.` }
          : { found: true, scenario }
      }),
  )

  server.registerTool(
    'search_scenarios',
    {
      title: 'Search scenarios',
      description: 'Search scenarios by name, description, setting, or tags.',
      inputSchema: { query: z.string().min(1), limit: limitSchema },
      annotations: readOnlyAnnotations,
    },
    ({ query, limit }) =>
      runReadTool(ctx, (db) => {
        const scenarios = scenarioRepository.search(db, query, limit ?? 20)
        return { scenarios: scenarios.map(scenarioSummary), total: scenarios.length }
      }),
  )

  server.registerTool(
    'list_tags',
    {
      title: 'List tags',
      description: 'List registered vault tags, optionally for one vault type.',
      inputSchema: { type: vaultTypeSchema.optional() },
      annotations: readOnlyAnnotations,
    },
    ({ type }) =>
      runReadTool(ctx, (db) => {
        const tags = listTags(db, type)
        return { tags, total: tags.length }
      }),
  )

  server.registerTool(
    'vault_info',
    {
      title: 'Read vault info',
      description: 'Read vault connection diagnostics and entity counts.',
      inputSchema: {},
      annotations: readOnlyAnnotations,
    },
    () =>
      runReadTool(ctx, (db) => ({
        dbPath: ctx.dbPath,
        readonly: ctx.readOnly,
        journalMode: db.journalMode(),
        server: { name: 'aventuras-vault', version: serverVersion },
        counts: {
          characters: count(db, 'SELECT COUNT(*) AS count FROM character_vault'),
          lorebooks: count(db, 'SELECT COUNT(*) AS count FROM lorebook_vault'),
          lorebookEntries: count(
            db,
            'SELECT COALESCE(SUM(json_array_length(entries)), 0) AS count FROM lorebook_vault',
          ),
          scenarios: count(db, 'SELECT COUNT(*) AS count FROM scenario_vault'),
          scenarioNpcs: count(
            db,
            'SELECT COALESCE(SUM(json_array_length(npcs)), 0) AS count FROM scenario_vault',
          ),
          tags: count(db, 'SELECT COUNT(*) AS count FROM vault_tags'),
        },
      })),
  )
}
