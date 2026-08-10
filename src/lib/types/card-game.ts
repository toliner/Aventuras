export type CardType = 'monster' | 'spell' | 'trap'
export type CardRulingStyle = 'permissive' | 'dramatic' | 'balanced'
export type CardZone =
  | 'deck'
  | 'hand'
  | 'monster-field'
  | 'spell-trap-field'
  | 'graveyard'
  | 'banished'

export interface CardDefinition {
  id: string
  name: string
  type: CardType
  printedEffect: string
  attack?: number
  defense?: number
  tags: string[]
  origin: 'generated' | 'manual' | 'manifested'
}

export interface CardInstance {
  id: string
  definitionId: string
  ownerId: string
  controllerId: string
  zone: CardZone
  faceUp: boolean
  battlePosition: 'attack' | 'defense' | null
  counters: Record<string, number>
  attackModifier: number
  defenseModifier: number
  temporary: boolean
}

export interface CardParticipant {
  id: string
  name: string
  kind: 'player' | 'ai'
  lifePoints: number
  deck: string[]
  hand: string[]
  monsterField: Array<string | null>
  spellTrapField: Array<string | null>
  graveyard: string[]
  banished: string[]
}

export interface CardRulingPrecedent {
  id: string
  subjectCardId?: string
  statement: string
  scope: 'duel' | 'campaign'
  createdAtEntryId?: string
}

export type CardStateOperation =
  | { type: 'draw'; participantId: string; count: number }
  | { type: 'move'; instanceId: string; to: CardZone; slot?: number; faceUp?: boolean }
  | { type: 'damage'; participantId: string; amount: number }
  | { type: 'heal'; participantId: string; amount: number }
  | { type: 'modify-stats'; instanceId: string; attack: number; defense: number }
  | { type: 'set-counter'; instanceId: string; name: string; amount: number }
  | { type: 'create-card'; definition: CardDefinition; ownerId: string; zone: CardZone }
  | { type: 'add-precedent'; precedent: CardRulingPrecedent }
  | {
      type: 'finish-duel'
      winnerId: string | null
      reason: 'life-points' | 'deck-out' | 'special' | 'draw'
    }

export interface CardRuling {
  id: string
  granularity: 'action' | 'combo' | 'turn'
  interpretation: string
  acceptedEffects: string[]
  opponentResponse?: string
  operations: CardStateOperation[]
  narrationBrief: string
  exceptionReason?: string
}

export interface CardDuelState {
  id: string
  status: 'active' | 'completed'
  turnNumber: number
  activeParticipantId: string
  phase: 'draw' | 'main' | 'battle' | 'end'
  participantOrder: [string, string]
  participants: Record<string, CardParticipant>
  instances: Record<string, CardInstance>
  winnerId: string | null
  resultReason?: 'life-points' | 'deck-out' | 'special' | 'draw'
  victoryOverrideUsed: boolean
}

export interface CardCampaignState {
  schemaVersion: 1
  collection: Record<string, CardDefinition>
  playerCollection: string[]
  playerDeck: string[]
  precedents: CardRulingPrecedent[]
  currentDuel: CardDuelState | null
  lastRuling: CardRuling | null
}
