import { describe, expect, it } from 'vitest'
import { cloneCardData } from './clone'

describe('cloneCardData', () => {
  it('copies reactive-style Proxy data that structuredClone rejects', () => {
    const source = new Proxy({ nested: { lifePoints: 4000 } }, {})
    expect(() => structuredClone(source)).toThrow()

    const copy = cloneCardData(source)
    expect(copy).toEqual({ nested: { lifePoints: 4000 } })
    expect(copy).not.toBe(source)
    expect(copy.nested).not.toBe(source.nested)
  })
})
