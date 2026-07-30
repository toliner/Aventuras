import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import { RO_TOOL_NAMES, RW_TOOL_NAMES } from './index.js'
import {
  connectServer,
  requiredString,
  textPayload,
  type ConnectedServer,
} from './entities.test-support.js'
import { entry, lorebookRow } from './lorebooks.test-support.js'

describe('MCP lorebook write tool validation and concurrency', () => {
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

  it('rejects an invalid entry type before mutation', async () => {
    // Given: an empty lorebook.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Enum lorebook' },
        }),
      ),
      'id',
    )

    // When: an unsupported entry type is submitted to the SDK boundary.
    const result = await connected.client.callTool({
      name: 'create_entry',
      arguments: { lorebookId, entry: { ...entry('Invalid'), type: 'person' } },
    })

    // Then: the request is reported as a tool error.
    expect(result.isError).toBe(true)
  })

  it('reports actionable merge validation failures without changing entries', async () => {
    // Given: a lorebook with two entries.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Validation lorebook' },
        }),
      ),
      'id',
    )
    await connected.client.callTool({
      name: 'create_entry',
      arguments: { lorebookId, entry: entry('One') },
    })
    await connected.client.callTool({
      name: 'create_entry',
      arguments: { lorebookId, entry: entry('Two') },
    })
    const before = lorebookRow(fixture.dbPath, lorebookId).entries

    // When: duplicate, undersized, and out-of-range merge requests are submitted.
    const duplicate = await connected.client.callTool({
      name: 'merge_entries',
      arguments: { lorebookId, indices: [1, 1], entry: entry('Merged') },
    })
    const single = await connected.client.callTool({
      name: 'merge_entries',
      arguments: { lorebookId, indices: [0], entry: entry('Merged') },
    })
    const outOfRange = await connected.client.callTool({
      name: 'merge_entries',
      arguments: { lorebookId, indices: [0, 9], entry: entry('Merged') },
    })

    // Then: each failure remains visible and the duplicate attempt leaves JSON untouched.
    expect(duplicate.isError).toBe(true)
    expect(requiredString(textPayload(duplicate), 'error')).toMatch(/distinct/i)
    expect(lorebookRow(fixture.dbPath, lorebookId).entries).toBe(before)
    expect(single.isError).toBe(true)
    expect(outOfRange.isError).toBe(true)
    expect(requiredString(textPayload(outOfRange), 'error')).toMatch(/index.*range/i)
  })

  it('requires one entry field for a partial update', async () => {
    // Given: a lorebook containing one entry.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Partial lorebook' },
        }),
      ),
      'id',
    )
    await connected.client.callTool({
      name: 'create_entry',
      arguments: { lorebookId, entry: entry('One') },
    })

    // When: no mutable entry field is supplied.
    const result = await connected.client.callTool({
      name: 'update_entry',
      arguments: { lorebookId, index: 0, entry: {} },
    })

    // Then: the handler identifies the incomplete partial update.
    expect(result.isError).toBe(true)
    expect(requiredString(textPayload(result), 'error')).toBe(
      'Provide at least one entry field to update.',
    )
  })

  it('serializes two concurrent entry appends without a lost update', async () => {
    // Given: an empty lorebook.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Concurrent lorebook' },
        }),
      ),
      'id',
    )

    // When: two entries append in parallel.
    const results = await Promise.all(
      ['Parallel one', 'Parallel two'].map((name) =>
        connected.client.callTool({
          name: 'create_entry',
          arguments: { lorebookId, entry: entry(name) },
        }),
      ),
    )

    // Then: both appends commit and the final array contains each entry.
    expect(results.every((result) => result.isError === undefined)).toBe(true)
    expect(JSON.parse(lorebookRow(fixture.dbPath, lorebookId).entries ?? '[]')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Parallel one' }),
        expect.objectContaining({ name: 'Parallel two' }),
      ]),
    )
  })

  it('merges concurrent partial entry updates from separate server connections', async () => {
    // Given: one entry and a second in-process server with its own per-call connections.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Concurrent entry patches' },
        }),
      ),
      'id',
    )
    await connected.client.callTool({
      name: 'create_entry',
      arguments: { lorebookId, entry: entry('Original') },
    })
    const secondServer = await connectServer(fixture.dbPath, false)

    try {
      // When: each server submits a patch to a distinct field on the same entry.
      const [descriptionResult, priorityResult] = await Promise.all([
        connected.client.callTool({
          name: 'update_entry',
          arguments: { lorebookId, index: 0, entry: { description: 'Revised description.' } },
        }),
        secondServer.client.callTool({
          name: 'update_entry',
          arguments: { lorebookId, index: 0, entry: { priority: 73 } },
        }),
      ])

      // Then: transaction-reselected state retains both independently updated fields.
      expect(descriptionResult.isError).toBeUndefined()
      expect(priorityResult.isError).toBeUndefined()
      expect(JSON.parse(lorebookRow(fixture.dbPath, lorebookId).entries ?? '[]')).toEqual([
        expect.objectContaining({ description: 'Revised description.', priority: 73 }),
      ])
    } finally {
      await secondServer.close()
    }
  })

  it('exposes exactly the completed 29/13 registry with destructive hints', async () => {
    // Given: read-write and read-only servers for the same vault.
    const readOnly = await connectServer(fixture.dbPath, true)
    try {
      // When: each server advertises its registered tools.
      const readWriteTools = (await connected.client.listTools()).tools
      const readOnlyTools = (await readOnly.client.listTools()).tools

      // Then: constants remain the sole registry contract and destructive entry changes are annotated.
      expect(readWriteTools.map((tool) => tool.name).sort()).toEqual([...RW_TOOL_NAMES].sort())
      expect(readOnlyTools.map((tool) => tool.name).sort()).toEqual([...RO_TOOL_NAMES].sort())
      expect(readWriteTools).toHaveLength(29)
      expect(readOnlyTools).toHaveLength(13)
      for (const name of ['delete_lorebook', 'delete_entry', 'merge_entries']) {
        expect(
          readWriteTools.find((tool) => tool.name === name)?.annotations?.destructiveHint,
        ).toBe(true)
      }
      expect(readWriteTools.find((tool) => tool.name === 'merge_entries')?.description).toContain(
        'permanently',
      )
    } finally {
      await readOnly.close()
    }
  })
})
