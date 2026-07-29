#!/usr/bin/env node

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'

import { openForMode } from './db/connection.js'
import { parseArgs } from './db/config.js'
import { resolveDbPath } from './db/locate.js'
import { buildServer } from './server.js'
import { RO_TOOL_NAMES, RW_TOOL_NAMES } from './tools/index.js'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2))
  let dbPath: string
  try {
    dbPath = resolveDbPath(args.db)
  } catch (error) {
    console.error(errorMessage(error))
    process.exit(1)
  }

  let journalMode: string
  try {
    const opened = openForMode(dbPath, args.readOnly)
    try {
      journalMode = opened.db.journalMode()
    } finally {
      opened.db.close()
    }
  } catch (error) {
    console.error(errorMessage(error))
    process.exit(1)
  }

  const server = buildServer({ dbPath, readOnly: args.readOnly })
  const transport = new StdioServerTransport()
  await server.connect(transport)

  const toolCount = args.readOnly ? RO_TOOL_NAMES.length : RW_TOOL_NAMES.length
  console.error(
    `[aventuras-vault] listening on stdio | db: ${dbPath} | journal: ${journalMode} | readonly: ${args.readOnly} | tools: ${toolCount}`,
  )

  let closing = false
  const close = (): void => {
    if (closing) {
      return
    }
    closing = true
    void server.close().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(errorMessage(error))
        process.exit(1)
      },
    )
  }
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
}

void main().catch((error: unknown) => {
  console.error(errorMessage(error))
  process.exit(1)
})
