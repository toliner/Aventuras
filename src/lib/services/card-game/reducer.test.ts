import { describe, expect, it } from 'vitest'
import type { CardCampaignState, CardDefinition, CardRuling } from '#lib/types/index.ts'
import { applyCardRuling, CardStateError } from './reducer.ts'

const monster: CardDefinition = {
  id: 'dragon',
  name: 'Ember Dragon',
  type: 'monster',
  printedEffect: 'Burns brighter when challenged.',
  attack: 1800,
  defense: 1200,
  tags: ['dragon'],
  origin: 'generated',
}

function campaign(): CardCampaignState {
  return {
    schemaVersion: 1,
    collection: { dragon: monster },
    playerCollection: ['dragon'],
    playerDeck: ['dragon'],
    precedents: [],
    lastRuling: null,
    currentDuel: {
      id: 'duel',
      status: 'active',
      turnNumber: 1,
      activeParticipantId: 'player',
      phase: 'main',
      participantOrder: ['player', 'opponent'],
      participants: {
        player: {
          id: 'player',
          name: 'Player',
          kind: 'player',
          lifePoints: 4000,
          deck: ['dragon-instance'],
          hand: [],
          monsterField: [null, null, null, null, null],
          spellTrapField: [null, null, null, null, null],
          graveyard: [],
          banished: [],
        },
        opponent: {
          id: 'opponent',
          name: 'Opponent',
          kind: 'ai',
          lifePoints: 4000,
          deck: [],
          hand: [],
          monsterField: [null, null, null, null, null],
          spellTrapField: [null, null, null, null, null],
          graveyard: [],
          banished: [],
        },
      },
      instances: {
        'dragon-instance': {
          id: 'dragon-instance',
          definitionId: 'dragon',
          ownerId: 'player',
          controllerId: 'player',
          zone: 'deck',
          faceUp: false,
          battlePosition: 'attack',
          counters: {},
          attackModifier: 0,
          defenseModifier: 0,
          temporary: false,
        },
      },
      winnerId: null,
      victoryOverrideUsed: false,
    },
  }
}

function ruling(operations: CardRuling['operations'], exceptionReason?: string): CardRuling {
  return {
    id: 'ruling',
    granularity: 'action',
    interpretation: 'test',
    acceptedEffects: [],
    operations,
    narrationBrief: 'test',
    exceptionReason,
  }
}

describe('applyCardRuling', () => {
  it('draws and moves cards without mutating the source state', () => {
    const source = campaign()
    const drawn = applyCardRuling(
      source,
      ruling([{ type: 'draw', participantId: 'player', count: 1 }]),
    )
    expect(source.currentDuel!.participants.player.deck).toEqual(['dragon-instance'])
    expect(drawn.currentDuel!.participants.player.hand).toEqual(['dragon-instance'])

    const summoned = applyCardRuling(
      drawn,
      ruling([{ type: 'move', instanceId: 'dragon-instance', to: 'monster-field', slot: 0 }]),
    )
    expect(summoned.currentDuel!.participants.player.hand).toEqual([])
    expect(summoned.currentDuel!.participants.player.monsterField[0]).toBe('dragon-instance')
  })

  it('automatically draws for the next player turn after a complete-turn ruling', () => {
    const turn = ruling([])
    turn.granularity = 'turn'
    const next = applyCardRuling(campaign(), turn)
    expect(next.currentDuel!.turnNumber).toBe(2)
    expect(next.currentDuel!.phase).toBe('main')
    expect(next.currentDuel!.participants.player.hand).toEqual(['dragon-instance'])
  })

  it('finishes a duel at zero LP unless a one-time exception is recorded', () => {
    const lost = applyCardRuling(
      campaign(),
      ruling([{ type: 'damage', participantId: 'player', amount: 4000 }]),
    )
    expect(lost.currentDuel!.status).toBe('completed')
    expect(lost.currentDuel!.winnerId).toBe('opponent')

    const survived = applyCardRuling(
      campaign(),
      ruling([{ type: 'damage', participantId: 'player', amount: 4000 }], 'A prior phoenix oath'),
    )
    expect(survived.currentDuel!.status).toBe('active')
    expect(survived.currentDuel!.victoryOverrideUsed).toBe(true)
  })

  it('allows one explicit dramatic exception to deck-out', () => {
    const emptyDeck = campaign()
    emptyDeck.currentDuel!.participants.player.deck = []
    delete emptyDeck.currentDuel!.instances['dragon-instance']
    const survived = applyCardRuling(
      emptyDeck,
      ruling(
        [{ type: 'draw', participantId: 'player', count: 1 }],
        'The empty deck becomes a card',
      ),
    )
    expect(survived.currentDuel!.status).toBe('active')
    expect(survived.currentDuel!.victoryOverrideUsed).toBe(true)

    const lost = applyCardRuling(
      survived,
      ruling([{ type: 'draw', participantId: 'player', count: 1 }], 'Try the same miracle again'),
    )
    expect(lost.currentDuel!.status).toBe('completed')
    expect(lost.currentDuel!.resultReason).toBe('deck-out')
  })

  it('rejects invalid references and full field slots', () => {
    expect(() =>
      applyCardRuling(campaign(), ruling([{ type: 'move', instanceId: 'missing', to: 'hand' }])),
    ).toThrow(CardStateError)

    const full = campaign()
    full.currentDuel!.participants.player.monsterField = ['a', 'b', 'c', 'd', 'e']
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      full.currentDuel!.instances[id] = {
        ...full.currentDuel!.instances['dragon-instance'],
        id,
        zone: 'monster-field',
      }
    }
    full.currentDuel!.participants.player.deck = ['dragon-instance']
    expect(() =>
      applyCardRuling(
        full,
        ruling([{ type: 'move', instanceId: 'dragon-instance', to: 'monster-field' }]),
      ),
    ).toThrow('No open monster-field slot')
  })
})
