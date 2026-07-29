import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import { RO_TOOL_NAMES } from './index.js'
import {
  characterCount,
  connectServer,
  ENTITY_TOOL_NAMES,
  requiredString,
  scenarioNpcs,
  scenarioRow,
  textPayload,
  type ConnectedServer,
} from './entities.test-support.js'

describe('MCP entity write tool concurrency and registry', () => {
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

  it('creates scenarios with MCP provenance', async () => {
    // Given: an empty scenario name.
    // When: a scenario is created through MCP.
    const created = textPayload(
      await connected.client.callTool({
        name: 'create_scenario',
        arguments: { name: 'Provenance scenario', settingSeed: 'A valley.' },
      }),
    )
    const id = requiredString(created, 'id')

    // Then: its source is recorded as MCP.
    expect(scenarioRow(fixture.dbPath, id).source).toBe('mcp')
  })

  it('serializes five parallel NPC appends through the immediate transaction', async () => {
    // Given: an MCP-created scenario.
    const scenarioId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_scenario',
          arguments: { name: 'Parallel NPC scenario', settingSeed: 'A market.' },
        }),
      ),
      'id',
    )

    // When: five appends are issued concurrently.
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        connected.client.callTool({
          name: 'add_scenario_npc',
          arguments: {
            scenarioId,
            npc: {
              name: `NPC ${index}`,
              role: 'merchant',
              description: 'A market regular.',
              relationship: 'neutral',
              traits: [],
            },
          },
        }),
      ),
    )

    // Then: every request succeeds and no append is lost.
    expect(results.every((result) => result.isError === undefined)).toBe(true)
    expect(JSON.parse(scenarioNpcs(fixture.dbPath, scenarioId) ?? '[]')).toHaveLength(5)
  })

  it('handles parallel deletes with one deletion and one graceful absence', async () => {
    // Given: an MCP-created character.
    const characterId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_character',
          arguments: { name: 'Parallel delete' },
        }),
      ),
      'id',
    )

    // When: two deletes race for the same id.
    const results = await Promise.all(
      [1, 2].map(() =>
        connected.client.callTool({ name: 'delete_character', arguments: { characterId } }),
      ),
    )
    const payloads = results.map(textPayload)

    // Then: one result confirms deletion and the other confirms prior absence.
    expect(results.every((result) => result.isError === undefined)).toBe(true)
    expect(payloads.filter((payload) => payload.found === false)).toHaveLength(1)
    expect(payloads.filter((payload) => payload.name === 'Parallel delete')).toHaveLength(1)
  })

  it('rejects a missing character name without changing character row count', async () => {
    // Given: the current character row count.
    const before = characterCount(fixture.dbPath)

    // When: the SDK receives invalid create input.
    const result = await connected.client.callTool({ name: 'create_character', arguments: {} })

    // Then: validation errors before a database mutation.
    expect(result.isError).toBe(true)
    expect(characterCount(fixture.dbPath)).toBe(before)
  })

  it('excludes entity write tools from the read-only registry', async () => {
    // Given: a separately connected read-only server.
    const readOnly = await connectServer(fixture.dbPath, true)
    try {
      // When: its registry is listed.
      const names = (await readOnly.client.listTools()).tools.map((tool) => tool.name)

      // Then: none of the entity mutations are exposed.
      expect(
        names.filter((name) => ENTITY_TOOL_NAMES.some((toolName) => toolName === name)),
      ).toEqual([])
    } finally {
      await readOnly.close()
    }
  })

  it('registers all read and entity write tools in read-write mode with destructive hints', async () => {
    // Given: the connected read-write server.
    // When: its registry is listed.
    const tools = (await connected.client.listTools()).tools
    const names = tools.map((tool) => tool.name).sort()

    // Then: this T6 registry has exactly twenty-two tools and marks destructive mutations.
    expect(names).toEqual([...RO_TOOL_NAMES, ...ENTITY_TOOL_NAMES].sort())
    expect(tools).toHaveLength(22)
    for (const name of ['delete_character', 'delete_scenario', 'remove_scenario_npc']) {
      expect(tools.find((tool) => tool.name === name)?.annotations?.destructiveHint).toBe(true)
    }
  })
})
