import { describe, it, expect } from 'vitest'
import {
  isSentinelAction,
  sentinelKind,
  SENTINEL_CONTENT,
  type NonActionKind,
} from './sentinelActions'
import type { EntryMetadata, StoryEntry } from '#lib/types/index.ts'

type EntryShape = Pick<StoryEntry, 'type' | 'metadata'>

function userAction(metadata: EntryMetadata | null): EntryShape {
  return { type: 'user_action', metadata }
}

describe('isSentinelAction', () => {
  it.each(Object.keys(SENTINEL_CONTENT) as NonActionKind[])(
    'returns true for user_action with actionType %s (metadata-keyed)',
    (kind) => {
      expect(isSentinelAction(userAction({ actionType: kind }))).toBe(true)
      expect(sentinelKind(userAction({ actionType: kind }))).toBe(kind)
    },
  )

  it('returns false for null metadata', () => {
    expect(isSentinelAction(userAction(null))).toBe(false)
    expect(sentinelKind(userAction(null))).toBeNull()
  })

  it('returns false for legacy entries whose metadata lacks actionType', () => {
    expect(isSentinelAction(userAction({ tokenCount: 12, model: 'gpt-4o' }))).toBe(false)
    expect(sentinelKind(userAction({ source: 'import' }))).toBeNull()
  })

  it('returns false for non-user_action entries even with a sentinel actionType', () => {
    expect(isSentinelAction({ type: 'narration', metadata: { actionType: 'wait' } })).toBe(false)
    expect(isSentinelAction({ type: 'system', metadata: { actionType: 'time' } })).toBe(false)
  })

  it('returns false for real action types like "do" and "say"', () => {
    expect(isSentinelAction(userAction({ actionType: 'do' }))).toBe(false)
    expect(isSentinelAction(userAction({ actionType: 'say' }))).toBe(false)
  })

  it('false-positive proof: user-typed sentinel content WITHOUT metadata.actionType is not a sentinel', () => {
    expect(isSentinelAction(userAction({ tokenCount: 4 }))).toBe(false)
    expect(isSentinelAction(userAction(null))).toBe(false)
  })

  it('translated-content simulation: foreign content WITH actionType wait is still detected', () => {
    const translatedEntry: StoryEntry = {
      id: 'e1',
      storyId: 's1',
      type: 'user_action',
      content: 'Attendez et observez.',
      parentId: null,
      position: 1,
      createdAt: 0,
      metadata: { actionType: 'wait' },
      branchId: null,
    }
    expect(isSentinelAction(translatedEntry)).toBe(true)
    expect(sentinelKind(translatedEntry)).toBe('wait')
  })
})

describe('SENTINEL_CONTENT', () => {
  it('covers exactly the four non-action kinds with natural phrasing (no bracket markers)', () => {
    expect(SENTINEL_CONTENT).toEqual({
      wait: 'Wait and observe.',
      observe: 'Look around carefully.',
      time: 'Let some time pass.',
      continue: 'Let the story continue.',
    })
    expect(Object.keys(SENTINEL_CONTENT)).toHaveLength(4)
    for (const content of Object.values(SENTINEL_CONTENT)) {
      expect(content).not.toContain('[')
      expect(content).not.toContain(']')
    }
  })
})
