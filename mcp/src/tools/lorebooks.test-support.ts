import { openDb } from '../db/connection.js'
import type { EntryType } from '../domain/types.js'

type LorebookRow = {
  readonly source: string
  readonly metadata: string | null
  readonly entries: string | null
}

type CountRow = { readonly count: number }

export type EntryInput = {
  readonly name: string
  readonly type: EntryType
  readonly description: string
  readonly keywords: readonly string[]
  readonly aliases: readonly string[]
  readonly injectionMode: 'always' | 'keyword' | 'never'
  readonly priority: number
}

export function entry(name: string, type: EntryType = 'character'): EntryInput {
  return {
    name,
    type,
    description: `${name} description`,
    keywords: [name.toLowerCase()],
    aliases: [`the ${name.toLowerCase()}`],
    injectionMode: 'keyword',
    priority: 10,
  }
}

export function lorebookRow(dbPath: string, id: string): LorebookRow {
  const db = openDb({ dbPath })
  try {
    const row = db
      .prepare<
        [string],
        LorebookRow
      >('SELECT source, metadata, entries FROM lorebook_vault WHERE id = ?')
      .get(id)
    if (row === undefined) throw new Error(`Lorebook ${id} was not found in raw SQL.`)
    return row
  } finally {
    db.close()
  }
}

export function countRows(dbPath: string, sql: string, id: string): number {
  const db = openDb({ dbPath })
  try {
    return db.prepare<[string], CountRow>(sql).get(id)?.count ?? 0
  } finally {
    db.close()
  }
}
