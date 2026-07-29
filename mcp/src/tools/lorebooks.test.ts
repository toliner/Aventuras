import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import {
  connectServer,
  requiredString,
  textPayload,
  type ConnectedServer,
} from './entities.test-support.js'
import { countRows, entry, lorebookRow } from './lorebooks.test-support.js'

describe('MCP lorebook write tools', () => {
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

  it('manages indexed entries without losing insertion order through merge and delete', async () => {
    // Given: a new lorebook and four ordered entries.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Order lorebook' },
        }),
      ),
      'id',
    )
    const initial = [
      entry('Alpha', 'character'),
      entry('Harbor', 'location'),
      entry('Compass', 'item'),
      entry('Guild', 'faction'),
    ]
    for (const value of initial) {
      await connected.client.callTool({
        name: 'create_entry',
        arguments: { lorebookId, entry: value },
      })
    }

    // When: an entry is partially updated, non-adjacent entries merge, then the merge is deleted.
    const listed = textPayload(
      await connected.client.callTool({ name: 'list_entries', arguments: { lorebookId } }),
    )
    await connected.client.callTool({
      name: 'update_entry',
      arguments: { lorebookId, index: 1, entry: { description: 'Harbor revised.' } },
    })
    const merged = textPayload(
      await connected.client.callTool({
        name: 'merge_entries',
        arguments: { lorebookId, indices: [0, 2], entry: entry('Atlas', 'concept') },
      }),
    )
    const afterMerge = textPayload(
      await connected.client.callTool({ name: 'list_entries', arguments: { lorebookId } }),
    )
    const persistedAfterMerge = lorebookRow(fixture.dbPath, lorebookId).entries
    const reread = textPayload(
      await connected.client.callTool({ name: 'read_entry', arguments: { lorebookId, index: 1 } }),
    )
    const deleted = textPayload(
      await connected.client.callTool({
        name: 'delete_entry',
        arguments: { lorebookId, index: 0 },
      }),
    )
    const afterDelete = textPayload(
      await connected.client.callTool({ name: 'list_entries', arguments: { lorebookId } }),
    )

    // Then: indices and persisted JSON preserve the expected merge semantics.
    expect(listed).toMatchObject({
      total: 4,
      entries: initial.map((value, index) => ({ index, name: value.name, type: value.type })),
    })
    expect(merged).toMatchObject({
      success: true,
      mergedIndex: 0,
      mergedFrom: ['Alpha', 'Compass'],
    })
    expect(afterMerge).toMatchObject({
      total: 3,
      entries: [
        { index: 0, name: 'Atlas' },
        { index: 1, name: 'Harbor' },
        { index: 2, name: 'Guild' },
      ],
    })
    expect(reread).toMatchObject({
      found: true,
      entry: { ...initial[1], description: 'Harbor revised.' },
    })
    expect(JSON.parse(persistedAfterMerge ?? '[]')).toEqual([
      entry('Atlas', 'concept'),
      { ...entry('Harbor', 'location'), description: 'Harbor revised.' },
      entry('Guild', 'faction'),
    ])
    expect(deleted).toMatchObject({ success: true, name: 'Atlas' })
    expect(afterDelete).toMatchObject({
      total: 2,
      entries: [{ name: 'Harbor' }, { name: 'Guild' }],
    })
  })

  it('persists lorebook tags and merges metadata provenance', async () => {
    // Given: a lorebook created with new tags.
    const created = textPayload(
      await connected.client.callTool({
        name: 'create_lorebook',
        arguments: { name: 'Provenance lorebook', tags: ['lorebook-provenance', 'lorebook-world'] },
      }),
    )
    const lorebookId = requiredString(created, 'id')

    // When: custom metadata is added and an absent lorebook is updated.
    const updated = await connected.client.callTool({
      name: 'update_lorebook',
      arguments: { lorebookId, metadata: { campaign: 'Northstar' } },
    })
    const absent = textPayload(
      await connected.client.callTool({
        name: 'update_lorebook',
        arguments: { lorebookId: 'missing-lorebook', name: 'No-op' },
      }),
    )

    // Then: tags and both provenance stamps are stored, while absence is not an error.
    expect(updated.isError).toBeUndefined()
    expect(lorebookRow(fixture.dbPath, lorebookId)).toMatchObject({ source: 'mcp' })
    expect(JSON.parse(lorebookRow(fixture.dbPath, lorebookId).metadata ?? '{}')).toMatchObject({
      createdBy: 'aventuras-mcp',
      lastEditedBy: 'aventuras-mcp',
      campaign: 'Northstar',
    })
    expect(
      countRows(
        fixture.dbPath,
        "SELECT COUNT(*) AS count FROM vault_tags WHERE type = 'lorebook' AND name = ?",
        'lorebook-provenance',
      ),
    ).toBe(1)
    expect(
      countRows(
        fixture.dbPath,
        "SELECT COUNT(*) AS count FROM vault_tags WHERE type = 'lorebook' AND name = ?",
        'lorebook-world',
      ),
    ).toBe(1)
    expect(absent).toMatchObject({ success: true, found: false })
  })

  it('deletes a lorebook with its entry count and removes its row', async () => {
    // Given: a lorebook with two entries.
    const lorebookId = requiredString(
      textPayload(
        await connected.client.callTool({
          name: 'create_lorebook',
          arguments: { name: 'Delete lorebook' },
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

    // When: the lorebook is permanently deleted.
    const deleted = textPayload(
      await connected.client.callTool({ name: 'delete_lorebook', arguments: { lorebookId } }),
    )

    // Then: the result reports its prior contents and the row is gone.
    expect(deleted).toMatchObject({ success: true, name: 'Delete lorebook', deletedEntryCount: 2 })
    expect(
      countRows(
        fixture.dbPath,
        'SELECT COUNT(*) AS count FROM lorebook_vault WHERE id = ?',
        lorebookId,
      ),
    ).toBe(0)
  })
})
