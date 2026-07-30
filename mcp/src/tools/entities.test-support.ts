import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import { openDb } from '../db/connection.js'
import { buildServer } from '../server.js'

export type ConnectedServer = {
  readonly client: Client
  readonly close: () => Promise<void>
}

type CharacterRow = { readonly source: string; readonly metadata: string | null }
type ScenarioRow = {
  readonly source: string
  readonly metadata: string | null
  readonly npcs: string | null
  readonly alternateGreetings: string | null
}
type NpcsRow = { readonly npcs: string | null }
type CountRow = { readonly count: number }

export const ENTITY_TOOL_NAMES = [
  'add_scenario_npc',
  'create_character',
  'create_scenario',
  'delete_character',
  'delete_scenario',
  'remove_scenario_npc',
  'update_character',
  'update_scenario',
  'update_scenario_npc',
] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTextContent(value: unknown): value is { readonly type: 'text'; readonly text: string } {
  return isRecord(value) && value.type === 'text' && typeof value.text === 'string'
}

export function textPayload(result: unknown): Record<string, unknown> {
  if (!isRecord(result) || !Array.isArray(result.content)) {
    throw new Error('Tool response did not contain content.')
  }
  const text = result.content.find(isTextContent)
  if (text?.type !== 'text') throw new Error('Tool response did not contain text content.')
  const payload: unknown = JSON.parse(text.text)
  if (!isRecord(payload)) throw new Error('Tool response text was not a JSON object.')
  return payload
}

export function requiredString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key]
  if (typeof value !== 'string') throw new Error(`Tool response field ${key} was not a string.`)
  return value
}

export async function connectServer(dbPath: string, readOnly: boolean): Promise<ConnectedServer> {
  const server = buildServer({ dbPath, readOnly })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'aventuras-mcp-entities-test', version: '0.1.0' })
  await server.connect(serverTransport)
  await client.connect(clientTransport)
  return { client, close: () => server.close() }
}

export function characterRow(dbPath: string, id: string): CharacterRow {
  const db = openDb({ dbPath })
  try {
    const row = db
      .prepare<[string], CharacterRow>('SELECT source, metadata FROM character_vault WHERE id = ?')
      .get(id)
    if (row === undefined) throw new Error(`Character ${id} was not found in raw SQL.`)
    return row
  } finally {
    db.close()
  }
}

export function scenarioRow(dbPath: string, id: string): ScenarioRow {
  const db = openDb({ dbPath })
  try {
    const row = db
      .prepare<
        [string],
        ScenarioRow
      >('SELECT source, metadata, npcs, alternate_greetings AS alternateGreetings FROM scenario_vault WHERE id = ?')
      .get(id)
    if (row === undefined) throw new Error(`Scenario ${id} was not found in raw SQL.`)
    return row
  } finally {
    db.close()
  }
}

export function scenarioNpcs(dbPath: string, id: string): string | null {
  const db = openDb({ dbPath })
  try {
    const row = db
      .prepare<[string], NpcsRow>('SELECT npcs FROM scenario_vault WHERE id = ?')
      .get(id)
    if (row === undefined) throw new Error(`Scenario ${id} was not found in raw SQL.`)
    return row.npcs
  } finally {
    db.close()
  }
}

export function characterCount(dbPath: string): number {
  const db = openDb({ dbPath })
  try {
    return (
      db.prepare<[], CountRow>('SELECT COUNT(*) AS count FROM character_vault').get()?.count ?? 0
    )
  } finally {
    db.close()
  }
}
