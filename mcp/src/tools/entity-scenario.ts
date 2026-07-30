import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import { createVaultScenario } from '../domain/mappers.js'
import {
  appendNpc,
  ensureTagRegistry,
  removeNpc,
  scenarioRepository,
  stampCreate,
  updateNpc,
} from '../domain/repositories.js'
import type { VaultScenario } from '../domain/types.js'
import type { ServerContext } from '../server.js'
import {
  npcAddInputSchema,
  npcRemoveInputSchema,
  npcUpdateInputSchema,
  scenarioCreateInputSchema,
  scenarioDeleteInputSchema,
  scenarioUpdateInputSchema,
} from './entities-inputs.js'
import { mergeProvenanceMetadata } from './lorebook-metadata.js'
import { runTool, scenarioSummary } from './read-result.js'

type ScenarioUpdate = {
  readonly name?: string
  readonly description?: string | null
  readonly settingSeed?: string
  readonly primaryCharacterName?: string
  readonly firstMessage?: string | null
  readonly tags?: string[]
  readonly favorite?: boolean
  readonly metadata?: Record<string, unknown>
}

function scenarioPatch(input: ScenarioUpdate, existing: VaultScenario) {
  return {
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(input.description === undefined ? {} : { description: input.description }),
    ...(input.settingSeed === undefined ? {} : { settingSeed: input.settingSeed }),
    ...(input.primaryCharacterName === undefined
      ? {}
      : { primaryCharacterName: input.primaryCharacterName }),
    ...(input.firstMessage === undefined ? {} : { firstMessage: input.firstMessage }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(input.favorite === undefined ? {} : { favorite: input.favorite }),
    metadata: mergeProvenanceMetadata(existing.metadata, input.metadata ?? {}),
  }
}

function stampScenarioNpcMutation(
  db: Parameters<typeof scenarioRepository.getById>[0],
  scenarioId: string,
): void {
  const scenario = scenarioRepository.getById(db, scenarioId)
  if (scenario === null) return
  scenarioRepository.updatePartial(db, scenarioId, {
    metadata: mergeProvenanceMetadata(scenario.metadata, {}),
  })
}

export function registerScenarioWriteTools(server: McpServer, ctx: ServerContext): void {
  server.registerTool(
    'create_scenario',
    {
      title: 'Create scenario',
      description: 'Create a vault scenario with MCP provenance.',
      inputSchema: scenarioCreateInputSchema,
    },
    ({
      name,
      settingSeed,
      description,
      primaryCharacterName,
      firstMessage,
      alternateGreetings,
      npcs,
      tags,
      favorite,
    }) =>
      runTool(ctx, (db) => {
        const scenario = createVaultScenario({
          name,
          description: description ?? null,
          settingSeed,
          npcs: npcs ?? [],
          primaryCharacterName: primaryCharacterName ?? '',
          firstMessage: firstMessage ?? null,
          alternateGreetings: alternateGreetings ?? [],
          tags: tags ?? [],
          favorite: favorite ?? false,
          source: 'mcp',
          originalFilename: null,
          metadata: stampCreate(undefined),
        })
        ensureTagRegistry(db, scenario.tags, 'scenario')
        scenarioRepository.insert(db, scenario)
        return { success: true, ...scenarioSummary(scenario) }
      }),
  )

  server.registerTool(
    'update_scenario',
    {
      title: 'Update scenario',
      description:
        'Update supplied scenario fields and retain MCP provenance. Manage NPCs with add_scenario_npc, update_scenario_npc, and remove_scenario_npc; alternate greetings are set at creation.',
      inputSchema: scenarioUpdateInputSchema,
    },
    (input) =>
      runTool(ctx, (db) => {
        const existing = scenarioRepository.getById(db, input.scenarioId)
        if (existing === null) {
          return { success: true, found: false, note: 'Scenario was already absent.' }
        }
        const patch = scenarioPatch(input, existing)
        if (patch.tags !== undefined) ensureTagRegistry(db, patch.tags, 'scenario')
        scenarioRepository.updatePartial(db, existing.id, patch)
        return { success: true, ...scenarioSummary({ ...existing, ...patch }) }
      }),
  )

  server.registerTool(
    'delete_scenario',
    {
      title: 'Delete scenario',
      description: 'Permanently delete a vault scenario. This cannot be undone.',
      inputSchema: scenarioDeleteInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ scenarioId }) =>
      runTool(ctx, (db) => {
        const existing = scenarioRepository.getById(db, scenarioId)
        if (existing === null) {
          return { success: true, found: false, note: 'Scenario was already absent.' }
        }
        scenarioRepository.remove(db, existing.id)
        return { success: true, id: existing.id, name: existing.name, deleted: true }
      }),
  )

  server.registerTool(
    'add_scenario_npc',
    {
      title: 'Add scenario NPC',
      description: 'Append an NPC to a scenario.',
      inputSchema: npcAddInputSchema,
    },
    ({ scenarioId, npc }) =>
      runTool(ctx, (db) => {
        appendNpc(db, scenarioId, npc)
        stampScenarioNpcMutation(db, scenarioId)
        return { success: true, id: scenarioId, npc }
      }),
  )

  server.registerTool(
    'update_scenario_npc',
    {
      title: 'Update scenario NPC',
      description: 'Replace one scenario NPC at its zero-based index.',
      inputSchema: npcUpdateInputSchema,
    },
    ({ scenarioId, index, npc }) =>
      runTool(ctx, (db) => {
        updateNpc(db, scenarioId, { index, npc })
        stampScenarioNpcMutation(db, scenarioId)
        return { success: true, id: scenarioId, index, npc }
      }),
  )

  server.registerTool(
    'remove_scenario_npc',
    {
      title: 'Remove scenario NPC',
      description: 'Permanently remove the scenario NPC at its zero-based index.',
      inputSchema: npcRemoveInputSchema,
      annotations: { destructiveHint: true },
    },
    ({ scenarioId, index }) =>
      runTool(ctx, (db) => {
        removeNpc(db, scenarioId, index)
        stampScenarioNpcMutation(db, scenarioId)
        return { success: true, id: scenarioId, index, deleted: true }
      }),
  )
}
