import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import {
  characterRow,
  connectServer,
  requiredString,
  scenarioNpcs,
  scenarioRow,
  textPayload,
  type ConnectedServer,
} from './entities.test-support.js'

describe('MCP entity write tools', () => {
  let fixture: MigratedDbFixture
  let connected: ConnectedServer

  beforeAll(async () => {
    fixture = createMigratedDb()
    connected = await connectServer(fixture.dbPath, false)
  })

  afterAll(async () => {
    await connected.close()
    cleanupDb(fixture.dir)
  })

  it('creates a character with MCP provenance and supports a read roundtrip', async () => {
    // Given: an empty migrated vault.
    // When: a character is created through the MCP server.
    const created = textPayload(
      await connected.client.callTool({
        name: 'create_character',
        arguments: { name: 'Ada', tags: ['party'] },
      }),
    )
    const id = requiredString(created, 'id')
    const read = textPayload(
      await connected.client.callTool({
        name: 'read_character',
        arguments: { characterId: id },
      }),
    )

    // Then: provenance is persisted and the entity is readable.
    expect(read).toMatchObject({ found: true, character: { id, name: 'Ada' } })
    expect(characterRow(fixture.dbPath, id)).toEqual({
      source: 'mcp',
      metadata: JSON.stringify({ createdBy: 'aventuras-mcp' }),
    })
  })

  it('merges character metadata while preserving creation provenance', async () => {
    // Given: an MCP-created character.
    const created = textPayload(
      await connected.client.callTool({
        name: 'create_character',
        arguments: { name: 'Metadata Ada' },
      }),
    )
    const id = requiredString(created, 'id')

    // When: metadata is partially updated.
    const result = await connected.client.callTool({
      name: 'update_character',
      arguments: { characterId: id, metadata: { campaign: 'Northstar' } },
    })
    const read = textPayload(
      await connected.client.callTool({
        name: 'read_character',
        arguments: { characterId: id },
      }),
    )

    // Then: both creation and edit provenance survive the merge.
    expect(result.isError).toBeUndefined()
    expect(read).toMatchObject({
      found: true,
      character: { metadata: { createdBy: 'aventuras-mcp', lastEditedBy: 'aventuras-mcp' } },
    })
    expect(JSON.parse(characterRow(fixture.dbPath, id).metadata ?? '{}')).toMatchObject({
      createdBy: 'aventuras-mcp',
      lastEditedBy: 'aventuras-mcp',
      campaign: 'Northstar',
    })
  })

  it('deletes a character and returns a non-error not-found read result', async () => {
    // Given: an MCP-created character.
    const id = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_character',
          arguments: { name: 'Delete Ada' },
        }),
      ),
      'id',
    )

    // When: it is deleted and then read.
    const deleted = textPayload(
      await connected.client.callTool({
        name: 'delete_character',
        arguments: { characterId: id },
      }),
    )
    const read = await connected.client.callTool({
      name: 'read_character',
      arguments: { characterId: id },
    })

    // Then: deletion confirms the name and reads report ordinary absence.
    expect(deleted).toMatchObject({ success: true, id, name: 'Delete Ada' })
    expect(read.isError).toBeUndefined()
    expect(textPayload(read)).toMatchObject({ found: false })
  })

  it('edits scenario NPCs by index with an exact persisted final array', async () => {
    // Given: an MCP-created scenario.
    const scenarioId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_scenario',
          arguments: { name: 'NPC scenario', settingSeed: 'A foggy port.' },
        }),
      ),
      'id',
    )
    const npc = (name: string) => ({
      name,
      role: 'guide',
      description: `${name} description`,
      relationship: 'ally',
      traits: [name],
    })

    // When: three NPCs are appended, index one is replaced, and index zero is removed.
    await connected.client.callTool({
      name: 'add_scenario_npc',
      arguments: { scenarioId, npc: npc('One') },
    })
    await connected.client.callTool({
      name: 'add_scenario_npc',
      arguments: { scenarioId, npc: npc('Two') },
    })
    await connected.client.callTool({
      name: 'add_scenario_npc',
      arguments: { scenarioId, npc: npc('Three') },
    })
    await connected.client.callTool({
      name: 'update_scenario_npc',
      arguments: { scenarioId, index: 1, npc: npc('Two replacement') },
    })
    await connected.client.callTool({
      name: 'remove_scenario_npc',
      arguments: { scenarioId, index: 0 },
    })

    // Then: only the expected two NPCs remain in their persisted order.
    expect(JSON.parse(scenarioNpcs(fixture.dbPath, scenarioId) ?? '[]')).toEqual([
      npc('Two replacement'),
      npc('Three'),
    ])
  })

  it('stamps MCP provenance after every scenario NPC mutation', async () => {
    // Given: an MCP-created scenario and two valid NPC values.
    const scenarioId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_scenario',
          arguments: { name: 'NPC provenance scenario', settingSeed: 'A lighthouse.' },
        }),
      ),
      'id',
    )
    const npc = (name: string) => ({
      name,
      role: 'watcher',
      description: `${name} description`,
      relationship: 'ally',
      traits: [name],
    })

    // When: each index-addressed NPC mutation runs in turn.
    await connected.client.callTool({
      name: 'add_scenario_npc',
      arguments: { scenarioId, npc: npc('One') },
    })
    const afterAdd = JSON.parse(scenarioRow(fixture.dbPath, scenarioId).metadata ?? '{}')
    await connected.client.callTool({
      name: 'update_scenario_npc',
      arguments: { scenarioId, index: 0, npc: npc('Two') },
    })
    const afterUpdate = JSON.parse(scenarioRow(fixture.dbPath, scenarioId).metadata ?? '{}')
    await connected.client.callTool({
      name: 'remove_scenario_npc',
      arguments: { scenarioId, index: 0 },
    })
    const afterRemove = JSON.parse(scenarioRow(fixture.dbPath, scenarioId).metadata ?? '{}')

    // Then: every mutation preserves creation provenance and records the MCP editor.
    for (const metadata of [afterAdd, afterUpdate, afterRemove]) {
      expect(metadata).toMatchObject({
        createdBy: 'aventuras-mcp',
        lastEditedBy: 'aventuras-mcp',
      })
    }
  })

  it('strips scenario JSON-array fields from update_scenario requests', async () => {
    // Given: a scenario whose creation-time arrays have known values.
    const originalNpc = {
      name: 'Keeper',
      role: 'watcher',
      description: 'Guards the archive.',
      relationship: 'ally',
      traits: ['patient'],
    }
    const scenarioId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_scenario',
          arguments: {
            name: 'Creation-only arrays',
            settingSeed: 'An archive.',
            npcs: [originalNpc],
            alternateGreetings: ['Welcome, archivist.'],
          },
        }),
      ),
      'id',
    )

    // When: update_scenario receives fields that only creation accepts.
    const result = await connected.client.callTool({
      name: 'update_scenario',
      arguments: {
        scenarioId,
        description: 'Updated without replacing arrays.',
        npcs: [],
        alternateGreetings: ['This must be ignored.'],
      },
    })

    // Then: Zod drops both JSON-array keys before the update handler runs.
    expect(result.isError).toBeUndefined()
    expect(JSON.parse(scenarioRow(fixture.dbPath, scenarioId).npcs ?? '[]')).toEqual([originalNpc])
    expect(JSON.parse(scenarioRow(fixture.dbPath, scenarioId).alternateGreetings ?? '[]')).toEqual([
      'Welcome, archivist.',
    ])
  })

  it('reports invalid NPC indexes as tool errors with the valid range', async () => {
    // Given: a scenario with one NPC.
    const scenarioId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_scenario',
          arguments: {
            name: 'Index scenario',
            settingSeed: 'A tower.',
            npcs: [
              {
                name: 'Guard',
                role: 'guard',
                description: 'At the gate.',
                relationship: 'foe',
                traits: [],
              },
            ],
          },
        }),
      ),
      'id',
    )

    // When: an out-of-range replacement is requested.
    const result = await connected.client.callTool({
      name: 'update_scenario_npc',
      arguments: {
        scenarioId,
        index: 99,
        npc: {
          name: 'Guard',
          role: 'guard',
          description: 'At the gate.',
          relationship: 'foe',
          traits: [],
        },
      },
    })

    // Then: the range error remains an MCP tool error.
    expect(result.isError).toBe(true)
    expect(requiredString(textPayload(result), 'error')).toMatch(/index.*range/i)
  })
})
