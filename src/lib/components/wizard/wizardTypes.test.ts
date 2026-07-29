import { describe, expect, it } from 'vitest'
import { selectGreetingScene } from './wizardTypes'

describe('selectGreetingScene', () => {
  it('S0.1 selects firstMessage at index 0', () => {
    expect(selectGreetingScene('F', ['A1'], 0)).toBe('F')
  })

  it('S0.2 selects alternate at index 2', () => {
    expect(selectGreetingScene('F', ['A1', 'A2'], 2)).toBe('A2')
  })

  it('S0.3 falls back to firstMessage when alternate slot missing', () => {
    expect(selectGreetingScene('F', [], 3)).toBe('F')
  })

  it('S0.4 returns null when nothing available', () => {
    expect(selectGreetingScene(null, [], 0)).toBeNull()
    expect(selectGreetingScene('', [''], 1)).toBeNull()
  })
})
