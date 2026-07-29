import { readFileSync } from 'node:fs'

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'

import { registerReadTools } from './tools/read.js'
import { registerWriteTools } from './tools/index.js'

const packageManifestSchema = z.object({ version: z.string().min(1) })

export const SERVER_NAME = 'aventuras-vault'
export const SERVER_VERSION = packageManifestSchema.parse(
  JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')),
).version

export type ServerContext = {
  readonly dbPath: string
  readonly readOnly: boolean
}

export function buildServer(ctx: ServerContext): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION })

  registerReadTools(server, ctx, SERVER_VERSION)
  if (!ctx.readOnly) {
    registerWriteTools(server, ctx)
  }

  return server
}
