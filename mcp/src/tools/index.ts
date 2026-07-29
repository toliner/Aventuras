import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import type { ServerContext } from '../server.js'

export const RO_TOOL_NAMES = [
  'list_characters',
  'list_entries',
  'list_lorebooks',
  'list_scenarios',
  'list_tags',
  'read_character',
  'read_entry',
  'read_lorebook_summary',
  'read_scenario',
  'search_characters',
  'search_lorebooks',
  'search_scenarios',
  'vault_info',
] as const

export const RW_TOOL_NAMES = [
  'add_scenario_npc',
  'create_character',
  'create_entry',
  'create_lorebook',
  'create_scenario',
  'delete_character',
  'delete_entry',
  'delete_lorebook',
  'delete_scenario',
  'list_characters',
  'list_entries',
  'list_lorebooks',
  'list_scenarios',
  'list_tags',
  'merge_entries',
  'read_character',
  'read_entry',
  'read_lorebook_summary',
  'read_scenario',
  'remove_scenario_npc',
  'search_characters',
  'search_lorebooks',
  'search_scenarios',
  'update_character',
  'update_entry',
  'update_lorebook',
  'update_scenario',
  'update_scenario_npc',
  'vault_info',
] as const

export function registerWriteTools(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- T6/T7 consumes this contract.
  _server: McpServer,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- T6/T7 consumes this contract.
  _ctx: ServerContext,
): void {
  // filled by T6/T7
}
