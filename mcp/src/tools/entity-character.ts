import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { createVaultCharacter } from '../domain/mappers.js'
import {
  characterRepository,
  ensureTagRegistry,
  stampCreate,
  stampUpdate,
} from '../domain/repositories.js'
import type { VaultCharacter, VisualDescriptors } from '../domain/types.js'
import type { ServerContext } from '../server.js'
import { characterSummary, runTool } from './read-result.js'
import {
  characterCreateInputSchema,
  characterDeleteInputSchema,
  characterUpdateInputSchema,
} from './entities-inputs.js'

type CharacterUpdate = {
  readonly name?: string
  readonly description?: string | null
  readonly traits?: string[]
  readonly visualDescriptors?: VisualDescriptors
  readonly portrait?: string | null
  readonly tags?: string[]
  readonly favorite?: boolean
  readonly metadata?: Record<string, unknown>
}

function characterPatch(input: CharacterUpdate, existing: VaultCharacter) {
  return {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.traits === undefined ? {} : { traits: input.traits }),
    ...(input.visualDescriptors === undefined
      ? {}
      : { visualDescriptors: input.visualDescriptors }),
    ...(input.portrait === undefined ? {} : { portrait: input.portrait }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(input.favorite === undefined ? {} : { favorite: input.favorite }),
    metadata: stampUpdate({ ...(existing.metadata ?? {}), ...(input.metadata ?? {}) }),
  }
}

export function registerCharacterWriteTools(server: McpServer, ctx: ServerContext): void {
  server.registerTool(
    'create_character',
    {
      title: 'Create character',
      description: 'Create a vault character with MCP provenance.',
      inputSchema: characterCreateInputSchema,
    },
    ({ name, description, traits, visualDescriptors, portrait, tags, favorite }) =>
      runTool(ctx, (db) => {
        const character = createVaultCharacter({
          name,
          description: description ?? null,
          traits: traits ?? [],
          visualDescriptors: visualDescriptors ?? {},
          portrait: portrait ?? null,
          tags: tags ?? [],
          favorite: favorite ?? false,
          source: 'mcp',
          originalStoryId: null,
          metadata: stampCreate(undefined),
        })
        ensureTagRegistry(db, character.tags, 'character')
        characterRepository.insert(db, character)
        return { success: true, ...characterSummary(character) }
      }),
  )

  server.registerTool(
    'update_character',
    {
      title: 'Update character',
      description: 'Update supplied character fields and retain MCP provenance.',
      inputSchema: characterUpdateInputSchema,
    },
    (input) =>
      runTool(ctx, (db) => {
        const existing = characterRepository.getById(db, input.characterId)
        if (existing === null) {
          return { success: true, found: false, note: 'Character was already absent.' }
        }
        const patch = characterPatch(input, existing)
        if (patch.tags !== undefined) ensureTagRegistry(db, patch.tags, 'character')
        characterRepository.updatePartial(db, existing.id, patch)
        return { success: true, ...characterSummary({ ...existing, ...patch }) }
      }),
  )

  server.registerTool(
    'delete_character',
    {
      title: 'Delete character',
      description: 'Permanently delete a vault character. This cannot be undone.',
      inputSchema: characterDeleteInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ characterId }) =>
      runTool(ctx, (db) => {
        const existing = characterRepository.getById(db, characterId)
        if (existing === null) {
          return { success: true, found: false, note: 'Character was already absent.' }
        }
        characterRepository.remove(db, existing.id)
        return { success: true, id: existing.id, name: existing.name, deleted: true }
      }),
  )
}
