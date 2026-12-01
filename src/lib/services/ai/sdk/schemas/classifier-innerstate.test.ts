import { describe, expect, it } from 'vitest'
import type { RuntimeVariable } from '#lib/services/packs/index.ts'
import { characterUpdateSchema, newCharacterSchema } from './classifier'
import { buildExtendedClassificationSchema } from './runtime-variables'

const characterRuntimeVariable: RuntimeVariable = {
  id: 'resolve-id',
  packId: 'pack-id',
  entityType: 'character',
  variableName: 'resolve',
  displayName: 'Resolve',
  variableType: 'text',
  color: '#ffffff',
  pinned: false,
  sortOrder: 0,
  createdAt: 0,
}

describe('classifier inner state schemas', () => {
  it('parses an innerState-only update with an integer time trigger', () => {
    // Given
    const update = {
      name: 'Elena',
      changes: {
        innerState: {
          goal: 'Reach the observatory',
          emotion: 'determined',
          plan: 'Leave at sunrise',
          planTrigger: {
            kind: 'time' as const,
            at: { years: 2, days: 14, hours: 6, minutes: 30 },
          },
        },
      },
    }

    // When
    const parsed = characterUpdateSchema.parse(update)

    // Then
    expect(parsed.changes.innerState).toEqual(update.changes.innerState)
  })

  it('parses innerState on a new character', () => {
    // Given
    const character = {
      name: 'Mira',
      innerState: {
        plan: 'Question the courier',
        planTrigger: { kind: 'condition' as const, condition: 'when the courier arrives' },
      },
    }

    // When
    const parsed = newCharacterSchema.parse(character)

    // Then
    expect(parsed.innerState).toEqual(character.innerState)
  })

  it('accepts absent and empty innerState values', () => {
    // Given
    const updateWithoutState = { name: 'Elena', changes: {} }
    const characterWithEmptyState = { name: 'Mira', innerState: {} }

    // When
    const parsedUpdate = characterUpdateSchema.parse(updateWithoutState)
    const parsedCharacter = newCharacterSchema.parse(characterWithEmptyState)

    // Then
    expect(parsedUpdate.changes.innerState).toBeUndefined()
    expect(parsedCharacter.innerState).toEqual({})
  })

  it('strips unknown keys from innerState objects', () => {
    // Given
    const update = {
      name: 'Elena',
      changes: {
        innerState: {
          emotion: 'wary',
          unsupported: 'discard me',
        },
        unknownChange: true,
      },
    }

    // When
    const parsed = characterUpdateSchema.parse(update)

    // Then
    expect(parsed.changes).toEqual({ innerState: { emotion: 'wary' } })
  })

  it('rejects a malformed planTrigger kind', () => {
    // Given
    const update = {
      name: 'Elena',
      changes: {
        innerState: {
          planTrigger: { kind: 'date', at: { days: 1 } },
        },
      },
    }

    // When / Then
    expect(() => characterUpdateSchema.parse(update)).toThrow()
  })

  it('preserves innerState while extending character updates with runtime variables', () => {
    // Given
    const schema = buildExtendedClassificationSchema({ character: [characterRuntimeVariable] })
    const classification = {
      entryUpdates: {
        characterUpdates: [
          {
            name: 'Elena',
            changes: {
              resolve: 'protect the village',
              innerState: {
                goal: 'Keep the village safe',
                planTrigger: { kind: 'condition' as const, condition: 'when the alarm sounds' },
              },
            },
          },
        ],
      },
      scene: {},
    }

    // When
    const parsed = schema.parse(classification)

    // Then
    expect(parsed).toMatchObject({
      entryUpdates: {
        characterUpdates: [
          {
            changes: {
              resolve: 'protect the village',
              innerState: classification.entryUpdates.characterUpdates[0].changes.innerState,
            },
          },
        ],
      },
    })
  })
})
