import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import type { ServerContext } from '../server.js'
import { registerCharacterWriteTools } from './entity-character.js'
import { registerScenarioWriteTools } from './entity-scenario.js'

export function registerEntityWriteTools(server: McpServer, ctx: ServerContext): void {
  registerCharacterWriteTools(server, ctx)
  registerScenarioWriteTools(server, ctx)
}
