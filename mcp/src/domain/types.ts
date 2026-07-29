// Duplicated from src/lib/types/index.ts:6-15 (VisualDescriptors).
export interface VisualDescriptors {
  face?: string
  hair?: string
  eyes?: string
  build?: string
  clothing?: string
  accessories?: string
  distinguishing?: string
}

export type EntryType = 'character' | 'location' | 'item' | 'faction' | 'concept' | 'event'
export type EntryInjectionMode = 'always' | 'keyword' | 'never'

// Duplicated from src/lib/types/index.ts:189, with 'mcp' for the unconstrained DB source column.
export type VaultCharacterSource = 'manual' | 'import' | 'story' | 'mcp'

// Duplicated from src/lib/types/index.ts:195-216.
export interface VaultCharacter {
  id: string
  name: string
  description: string | null
  traits: string[]
  visualDescriptors: VisualDescriptors
  portrait: string | null
  tags: string[]
  favorite: boolean
  source: VaultCharacterSource
  originalStoryId: string | null
  metadata: Record<string, unknown> | null
  createdAt: number
  updatedAt: number
}

// Duplicated from src/lib/types/index.ts:220, with 'mcp' for the unconstrained DB source column.
export type VaultLorebookSource = 'import' | 'story' | 'manual' | 'mcp'

// Duplicated from src/lib/types/index.ts:222-227.
export interface VaultLorebookMetadata {
  format: 'aventura' | 'sillytavern' | 'unknown'
  totalEntries: number
  entryBreakdown: Record<EntryType, number>
  [key: string]: unknown
}

// Duplicated from src/lib/types/index.ts:233-255.
export interface VaultLorebook {
  id: string
  name: string
  description: string | null
  entries: VaultLorebookEntry[]
  tags: string[]
  favorite: boolean
  source: VaultLorebookSource
  originalFilename: string | null
  originalStoryId: string | null
  metadata: VaultLorebookMetadata | null
  createdAt: number
  updatedAt: number
}

// Duplicated from src/lib/types/index.ts:261-269; vault entries deliberately have no id.
export interface VaultLorebookEntry {
  name: string
  type: EntryType
  description: string
  keywords: string[]
  aliases: string[]
  injectionMode: EntryInjectionMode
  priority: number
}

// Duplicated from src/lib/types/index.ts:273, with 'mcp' for the unconstrained DB source column.
export type VaultScenarioSource = 'import' | 'wizard' | 'manual' | 'mcp'

// Duplicated from src/lib/types/index.ts:275-281.
export interface VaultScenarioNpc {
  name: string
  role: string
  description: string
  relationship: string
  traits: string[]
}

// Duplicated from src/lib/types/index.ts:283-292.
export interface VaultScenarioMetadata {
  cardVersion?: string
  sourceUrl?: string
  importing?: boolean
  hasFirstMessage?: boolean
  alternateGreetingsCount?: number
  npcCount?: number
  linkedLorebookId?: string
  [key: string]: unknown
}

// Duplicated from src/lib/types/index.ts:298-325.
export interface VaultScenario {
  id: string
  name: string
  description: string | null
  settingSeed: string
  npcs: VaultScenarioNpc[]
  primaryCharacterName: string
  firstMessage: string | null
  alternateGreetings: string[]
  tags: string[]
  favorite: boolean
  source: VaultScenarioSource
  originalFilename: string | null
  metadata: VaultScenarioMetadata | null
  createdAt: number
  updatedAt: number
}

// Duplicated from src/lib/types/index.ts:1011-1019 and database.ts:4013-4021.
export type VaultType = 'character' | 'lorebook' | 'scenario'

export interface VaultTag {
  id: string
  name: string
  type: VaultType
  color: string
  createdAt: number
}
