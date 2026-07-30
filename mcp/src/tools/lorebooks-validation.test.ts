import { randomUUID } from 'node:crypto'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { openDb, type DatabaseHandle } from '../db/connection.js'
import { lorebookRepository, withEntries } from '../domain/repositories.js'
import type { VaultLorebookEntry } from '../domain/types.js'
import { cleanupDb, createMigratedDb, type MigratedDbFixture } from '../test/fixture.js'
import { RO_TOOL_NAMES, RW_TOOL_NAMES } from './index.js'
import {
  connectServer,
  requiredString,
  textPayload,
  type ConnectedServer,
} from './entities.test-support.js'
import { entry, lorebookRow } from './lorebooks.test-support.js'

// Race contract for the update_entry merge, pinned deterministically at repository level.
//
// better-sqlite3 is fully synchronous: every statement runs to completion on this thread before
// the next one starts. Two OS processes racing on the same SQLite file can interleave the
// statements of their update_entry handlers in any order, and calling the steps below by hand
// reproduces exactly one such interleaving — B's read lands before A's commit — so no threads,
// workers, or timers are needed to exercise the race deterministically.
//
// The F2 code-quality audit confirmed the shipped fix is correct but rejected the earlier
// regression test: the in-process InMemoryTransport plus synchronous runTool/withDb/withEntries
// serializes Promise.all'ed tool calls, so the pre-fix implementation passed that test too.
// These tests pin both sides of the contract instead:
//
// - stale = the pre-fix tool behavior: read the lorebook OUTSIDE the transaction (preReadEntry),
//   merge the patch into that snapshot, then rewrite the stale entry inside the transaction
//   (staleCommit). The two halves are exposed separately because the hazard only appears when the
//   pre-read lands before the concurrent commit.
// - fresh = the shipped tool behavior in lorebook-entries.ts: merge from the row re-selected
//   INSIDE the immediate transaction (freshMerge), so a concurrently committed edit is folded in.

type EntryPatch = Partial<VaultLorebookEntry>

const RACE_ENTRY: VaultLorebookEntry = {
  name: 'Race',
  type: 'concept',
  description: 'orig',
  keywords: [],
  aliases: [],
  injectionMode: 'keyword',
  priority: 1,
}

function seedRaceLorebook(db: DatabaseHandle, name: string): string {
  const id = randomUUID()
  const now = Date.now()
  lorebookRepository.insert(db, {
    id,
    name,
    description: null,
    entries: [{ ...RACE_ENTRY }],
    tags: [],
    favorite: false,
    source: 'manual',
    originalFilename: null,
    originalStoryId: null,
    metadata: null,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

function preReadEntry(db: DatabaseHandle, lorebookId: string, index: number): VaultLorebookEntry {
  const lorebook = lorebookRepository.getById(db, lorebookId)
  if (lorebook === null) {
    throw new Error(`Lorebook ${lorebookId} not found`)
  }
  const current = lorebook.entries[index]
  if (current === undefined) {
    throw new Error(`Entry index ${index} out of range`)
  }
  return current
}

function staleCommit(
  db: DatabaseHandle,
  lorebookId: string,
  index: number,
  merged: VaultLorebookEntry,
): void {
  // The immediate transaction does re-select the row, but the pre-fix handler replaced it with a
  // value merged from its own earlier snapshot, so the rewrite clobbers any concurrent commit.
  withEntries(db, lorebookId, (entries) => {
    entries[index] = merged
  })
}

function freshMerge(
  db: DatabaseHandle,
  lorebookId: string,
  index: number,
  patch: EntryPatch,
): void {
  // The shipped pattern: the merge reads the re-selected row INSIDE the transaction, never an
  // earlier snapshot, so a concurrent commit is always visible to it.
  withEntries(db, lorebookId, (entries) => {
    const current = entries[index]
    if (current === undefined) {
      throw new Error(`Entry index ${index} out of range`)
    }
    entries[index] = { ...current, ...patch }
  })
}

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

  it('the pre-transaction merge pattern loses a concurrent edit under read-before-commit interleaving', () => {
    // Given: one seeded entry and two handles on the same file — two processes' worth of
    // connections to the one shared SQLite database.
    const handleA = openDb({ dbPath: fixture.dbPath })
    const handleB = openDb({ dbPath: fixture.dbPath })

    try {
      const lorebookId = seedRaceLorebook(handleA, 'Stale merge race')

      // When: the loss ordering runs — B pre-reads, A commits, then B commits the value it
      // merged from the pre-read snapshot.
      const bSnapshot = preReadEntry(handleB, lorebookId, 0)
      const bStaleMerge = { ...bSnapshot, priority: 99 }
      freshMerge(handleA, lorebookId, 0, { description: 'A edit' })
      staleCommit(handleB, lorebookId, 0, bStaleMerge)

      // Then: A's description edit is lost. B's snapshot predates it, and the stale commit
      // replaced the whole entry from that snapshot.
      expect(JSON.parse(lorebookRow(fixture.dbPath, lorebookId).entries ?? '[]')).toEqual([
        { ...RACE_ENTRY, priority: 99 },
      ])
    } finally {
      handleA.close()
      handleB.close()
    }
  })

  it('the shipped in-transaction merge preserves concurrent distinct-field edits', () => {
    // Given: a fresh seeded entry and two handles, with the SAME read-before-commit ordering.
    const handleA = openDb({ dbPath: fixture.dbPath })
    const handleB = openDb({ dbPath: fixture.dbPath })

    try {
      const lorebookId = seedRaceLorebook(handleA, 'Fresh merge race')

      // When: B pre-reads exactly like the stale handler would, A commits, then B merges its
      // patch INSIDE the immediate transaction — which re-selects the row A just committed.
      const bSnapshot = preReadEntry(handleB, lorebookId, 0)
      expect(bSnapshot).toEqual(RACE_ENTRY)
      freshMerge(handleA, lorebookId, 0, { description: 'A edit' })
      freshMerge(handleB, lorebookId, 0, { priority: 99 })

      // Then: both distinct-field edits survive — the stale pre-read snapshot is never
      // consulted, the in-transaction re-read is authoritative.
      expect(JSON.parse(lorebookRow(fixture.dbPath, lorebookId).entries ?? '[]')).toEqual([
        { ...RACE_ENTRY, description: 'A edit', priority: 99 },
      ])
    } finally {
      handleA.close()
      handleB.close()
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
