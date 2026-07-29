import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import type { ServerContext } from '../server.js'
import { registerLorebookEntryWriteTools } from './lorebook-entries.js'
import { registerLorebookVaultWriteTools } from './lorebook-vault.js'

export function registerLorebookWriteTools(server: McpServer, ctx: ServerContext): void {
  registerLorebookVaultWriteTools(server, ctx)
  registerLorebookEntryWriteTools(server, ctx)
}
