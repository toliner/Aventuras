import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { createVaultLorebook } from '../domain/mappers.js'
import { ensureTagRegistry, lorebookRepository } from '../domain/repositories.js'
import type { VaultLorebook } from '../domain/types.js'
import type { ServerContext } from '../server.js'
import {
  lorebookCreateInputSchema,
  lorebookDeleteInputSchema,
  lorebookUpdateInputSchema,
} from './lorebooks-inputs.js'
import { createLorebookMetadata, updateLorebookMetadata } from './lorebook-metadata.js'
import { lorebookSummary, runTool } from './read-result.js'

type LorebookUpdate = {
  readonly name?: string
  readonly description?: string
  readonly tags?: string[]
  readonly favorite?: boolean
  readonly metadata?: Record<string, unknown>
}

function lorebookPatch(input: LorebookUpdate, existing: VaultLorebook) {
  return {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(input.favorite === undefined ? {} : { favorite: input.favorite }),
    metadata: updateLorebookMetadata(existing.metadata, input.metadata ?? {}),
  }
}

export function registerLorebookVaultWriteTools(server: McpServer, ctx: ServerContext): void {
  server.registerTool(
    'create_lorebook',
    {
      title: 'Create lorebook',
      description: 'Create an empty vault lorebook with MCP provenance.',
      inputSchema: lorebookCreateInputSchema,
    },
    ({ name, description, tags }) =>
      runTool(ctx, (db) => {
        const lorebook = createVaultLorebook({
          name,
          description: description ?? null,
          entries: [],
          tags: tags ?? [],
          favorite: false,
          source: 'mcp',
          originalFilename: null,
          originalStoryId: null,
          metadata: createLorebookMetadata(),
        })
        ensureTagRegistry(db, lorebook.tags, 'lorebook')
        lorebookRepository.insert(db, lorebook)
        return { success: true, ...lorebookSummary(lorebook) }
      }),
  )

  server.registerTool(
    'update_lorebook',
    {
      title: 'Update lorebook',
      description: 'Update supplied lorebook fields and retain MCP provenance.',
      inputSchema: lorebookUpdateInputSchema,
    },
    (input) =>
      runTool(ctx, (db) => {
        const existing = lorebookRepository.getById(db, input.lorebookId)
        if (existing === null) {
          return { success: true, found: false, note: 'Lorebook was already absent.' }
        }
        const patch = lorebookPatch(input, existing)
        if (patch.tags !== undefined) ensureTagRegistry(db, patch.tags, 'lorebook')
        lorebookRepository.updatePartial(db, existing.id, patch)
        return { success: true, ...lorebookSummary({ ...existing, ...patch }) }
      }),
  )

  server.registerTool(
    'delete_lorebook',
    {
      title: 'Delete lorebook',
      description:
        'Permanently delete a vault lorebook and all of its entries. This cannot be undone.',
      inputSchema: lorebookDeleteInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ lorebookId }) =>
      runTool(ctx, (db) => {
        const existing = lorebookRepository.getById(db, lorebookId)
        if (existing === null) {
          return { success: true, found: false, note: 'Lorebook was already absent.' }
        }
        lorebookRepository.remove(db, existing.id)
        return {
          success: true,
          id: existing.id,
          name: existing.name,
          deletedEntryCount: existing.entries.length,
          deleted: true,
        }
      }),
  )
}
