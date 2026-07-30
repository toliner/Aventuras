import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { ToolInputError } from '../domain/errors.js'
import {
  appendEntry,
  lorebookRepository,
  mergeEntries,
  removeEntry,
  withEntries,
} from '../domain/repositories.js'
import type { VaultLorebook, VaultLorebookEntry } from '../domain/types.js'
import type { ServerContext } from '../server.js'
import {
  entryCreateInputSchema,
  entryDeleteInputSchema,
  entryMergeInputSchema,
  entryUpdateInputSchema,
} from './lorebooks-inputs.js'
import { updateLorebookMetadata } from './lorebook-metadata.js'
import { runTool } from './read-result.js'

function lorebookForEntry(
  db: Parameters<typeof lorebookRepository.getById>[0],
  id: string,
): VaultLorebook {
  const lorebook = lorebookRepository.getById(db, id)
  if (lorebook === null) {
    throw new ToolInputError(
      `Lorebook ${id} was not found. List lorebooks and retry with a valid id.`,
    )
  }
  return lorebook
}

function entryAt(
  entries: readonly VaultLorebookEntry[],
  lorebookId: string,
  index: number,
): VaultLorebookEntry {
  const entry = entries[index]
  if (entry === undefined) {
    throw new ToolInputError(`Entry index ${index} is out of range for lorebook ${lorebookId}.`)
  }
  return entry
}

function stampEntryMutation(
  db: Parameters<typeof lorebookRepository.getById>[0],
  id: string,
): VaultLorebook {
  const lorebook = lorebookForEntry(db, id)
  lorebookRepository.updatePartial(db, id, {
    metadata: updateLorebookMetadata(lorebook.metadata, {}),
  })
  return lorebook
}

export function registerLorebookEntryWriteTools(server: McpServer, ctx: ServerContext): void {
  server.registerTool(
    'create_entry',
    {
      title: 'Create lorebook entry',
      description: 'Append a full entry to a lorebook.',
      inputSchema: entryCreateInputSchema,
    },
    ({ lorebookId, entry }) =>
      runTool(ctx, (db) => {
        appendEntry(db, lorebookId, entry)
        const stored = stampEntryMutation(db, lorebookId)
        return { success: true, index: stored.entries.length - 1 }
      }),
  )

  server.registerTool(
    'update_entry',
    {
      title: 'Update lorebook entry',
      description: 'Update one or more fields of the entry at its zero-based index.',
      inputSchema: entryUpdateInputSchema,
    },
    ({ lorebookId, index, entry }) =>
      runTool(ctx, (db) => {
        if (!Object.values(entry).some((value) => value !== undefined)) {
          throw new ToolInputError('Provide at least one entry field to update.')
        }
        const updatedEntry: { entry: VaultLorebookEntry | null } = { entry: null }
        withEntries(db, lorebookId, (entries) => {
          const currentEntry = entryAt(entries, lorebookId, index)
          const mergedEntry = { ...currentEntry, ...entry }
          entries[index] = mergedEntry
          updatedEntry.entry = mergedEntry
        })
        if (updatedEntry.entry === null) {
          throw new ToolInputError(
            `Entry index ${index} is out of range for lorebook ${lorebookId}.`,
          )
        }
        stampEntryMutation(db, lorebookId)
        return { success: true, id: lorebookId, index, entry: updatedEntry.entry }
      }),
  )

  server.registerTool(
    'delete_entry',
    {
      title: 'Delete lorebook entry',
      description: 'Permanently remove the lorebook entry at its zero-based index.',
      inputSchema: entryDeleteInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ lorebookId, index }) =>
      runTool(ctx, (db) => {
        const lorebook = lorebookForEntry(db, lorebookId)
        const name = entryAt(lorebook.entries, lorebookId, index).name
        removeEntry(db, lorebookId, index)
        stampEntryMutation(db, lorebookId)
        return { success: true, id: lorebookId, index, name, deleted: true }
      }),
  )

  server.registerTool(
    'merge_entries',
    {
      title: 'Merge lorebook entries',
      description:
        'Replace two or more indexed entries with one merged entry at the lowest index. The replaced entries are permanently removed and cannot be recovered.',
      inputSchema: entryMergeInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ lorebookId, indices, entry }) =>
      runTool(ctx, (db) => {
        const lorebook = lorebookForEntry(db, lorebookId)
        const mergedFrom = indices.map((index) => entryAt(lorebook.entries, lorebookId, index).name)
        mergeEntries(db, lorebookId, { indices, entry })
        stampEntryMutation(db, lorebookId)
        return { success: true, mergedIndex: Math.min(...indices), mergedFrom }
      }),
  )
}
