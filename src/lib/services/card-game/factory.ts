import type {
  CardCampaignState,
  CardDefinition,
  CardInstance,
  CardParticipant,
} from '#lib/types/index.ts'

function shuffled<T>(values: T[]): T[] {
  const result = [...values]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function emptyParticipant(id: string, name: string, kind: 'player' | 'ai'): CardParticipant {
  return {
    id,
    name,
    kind,
    lifePoints: 4000,
    deck: [],
    hand: [],
    monsterField: [null, null, null, null, null],
    spellTrapField: [null, null, null, null, null],
    graveyard: [],
    banished: [],
  }
}

function addDeck(
  definitions: CardDefinition[],
  prefix: string,
  owner: CardParticipant,
  collection: Record<string, CardDefinition>,
  instances: Record<string, CardInstance>,
): string[] {
  const ids: string[] = []
  definitions.forEach((source, index) => {
    const definitionId = `${prefix}-${source.id}-${index}`
    const definition = { ...source, id: definitionId }
    collection[definitionId] = definition
    const instanceId = crypto.randomUUID()
    instances[instanceId] = {
      id: instanceId,
      definitionId,
      ownerId: owner.id,
      controllerId: owner.id,
      zone: 'deck',
      faceUp: false,
      battlePosition: definition.type === 'monster' ? 'attack' : null,
      counters: {},
      attackModifier: 0,
      defenseModifier: 0,
      temporary: false,
    }
    ids.push(instanceId)
  })
  return shuffled(ids)
}

export function createCardCampaign(
  playerName: string,
  opponentName: string,
  playerDefinitions: CardDefinition[],
  opponentDefinitions: CardDefinition[],
): CardCampaignState {
  if (playerDefinitions.length !== 20 || opponentDefinitions.length !== 20) {
    throw new Error('Both duelists need exactly 20 cards')
  }
  const player = emptyParticipant('player', playerName, 'player')
  const opponent = emptyParticipant('opponent', opponentName, 'ai')
  const collection: Record<string, CardDefinition> = {}
  const instances: Record<string, CardInstance> = {}
  player.deck = addDeck(playerDefinitions, 'player', player, collection, instances)
  opponent.deck = addDeck(opponentDefinitions, 'opponent', opponent, collection, instances)

  for (let i = 0; i < 5; i++) {
    const playerCard = player.deck.shift()!
    instances[playerCard].zone = 'hand'
    instances[playerCard].faceUp = true
    player.hand.push(playerCard)
    const opponentCard = opponent.deck.shift()!
    instances[opponentCard].zone = 'hand'
    opponent.hand.push(opponentCard)
  }

  return {
    schemaVersion: 1,
    collection,
    playerCollection: Object.values(collection)
      .filter((card) => card.id.startsWith('player-'))
      .map((card) => card.id),
    playerDeck: Object.values(collection)
      .filter((card) => card.id.startsWith('player-'))
      .map((card) => card.id),
    precedents: [],
    lastRuling: null,
    currentDuel: {
      id: crypto.randomUUID(),
      status: 'active',
      turnNumber: 1,
      activeParticipantId: player.id,
      phase: 'main',
      participantOrder: [player.id, opponent.id],
      participants: { [player.id]: player, [opponent.id]: opponent },
      instances,
      winnerId: null,
      victoryOverrideUsed: false,
    },
  }
}
