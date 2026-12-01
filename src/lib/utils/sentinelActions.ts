import type { StoryEntry } from '#lib/types/index.ts'

export type NonActionKind = 'wait' | 'observe' | 'time' | 'continue'

export const SENTINEL_CONTENT: Record<NonActionKind, string> = {
  wait: 'Wait and observe.',
  observe: 'Look around carefully.',
  time: 'Let some time pass.',
  continue: 'Let the story continue.',
}

const NON_ACTION_KINDS: ReadonlySet<string> = new Set(Object.keys(SENTINEL_CONTENT))

function getSentinelKind(entry: Pick<StoryEntry, 'type' | 'metadata'>): NonActionKind | null {
  if (entry.type !== 'user_action') return null
  const actionType = entry.metadata?.actionType
  if (typeof actionType === 'string' && NON_ACTION_KINDS.has(actionType)) {
    return actionType as NonActionKind
  }
  return null
}

export function sentinelKind(entry: Pick<StoryEntry, 'type' | 'metadata'>): NonActionKind | null {
  return getSentinelKind(entry)
}

// Detection is keyed EXCLUSIVELY on metadata.actionType, never on entry content:
// translated sentinel content must still be detected after UI-localization.
export function isSentinelAction(entry: Pick<StoryEntry, 'type' | 'metadata'>): boolean {
  return getSentinelKind(entry) !== null
}
