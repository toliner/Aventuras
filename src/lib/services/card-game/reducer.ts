import type {
  CardCampaignState,
  CardDuelState,
  CardInstance,
  CardParticipant,
  CardRuling,
  CardStateOperation,
  CardZone,
} from '#lib/types/index.ts'
import { cloneCardData } from './clone.ts'

const FIELD_SIZE = 5

export class CardStateError extends Error {}

function clone<T>(value: T): T {
  return cloneCardData(value)
}

function participant(duel: CardDuelState, id: string): CardParticipant {
  const found = duel.participants[id]
  if (!found) throw new CardStateError(`Unknown participant: ${id}`)
  return found
}

function instance(duel: CardDuelState, id: string): CardInstance {
  const found = duel.instances[id]
  if (!found) throw new CardStateError(`Unknown card instance: ${id}`)
  return found
}

function removeFromZones(owner: CardParticipant, instanceId: string): void {
  owner.deck = owner.deck.filter((id) => id !== instanceId)
  owner.hand = owner.hand.filter((id) => id !== instanceId)
  owner.monsterField = owner.monsterField.map((id) => (id === instanceId ? null : id))
  owner.spellTrapField = owner.spellTrapField.map((id) => (id === instanceId ? null : id))
  owner.graveyard = owner.graveyard.filter((id) => id !== instanceId)
  owner.banished = owner.banished.filter((id) => id !== instanceId)
}

function placeInZone(duel: CardDuelState, card: CardInstance, zone: CardZone, slot?: number): void {
  const controller = participant(duel, card.controllerId)
  const owner = participant(duel, card.ownerId)
  for (const p of Object.values(duel.participants)) removeFromZones(p, card.id)

  if (zone === 'monster-field' || zone === 'spell-trap-field') {
    const field = zone === 'monster-field' ? controller.monsterField : controller.spellTrapField
    const target = slot ?? field.findIndex((id) => id === null)
    if (target < 0 || target >= FIELD_SIZE || field[target] !== null) {
      throw new CardStateError(`No open ${zone} slot`)
    }
    field[target] = card.id
  } else {
    const zones: Record<Exclude<CardZone, 'monster-field' | 'spell-trap-field'>, string[]> = {
      deck: owner.deck,
      hand: owner.hand,
      graveyard: owner.graveyard,
      banished: owner.banished,
    }
    zones[zone].push(card.id)
  }
  card.zone = zone
}

function applyOperation(state: CardCampaignState, operation: CardStateOperation): void {
  const duel = state.currentDuel
  if (!duel || duel.status !== 'active') throw new CardStateError('No active duel')

  switch (operation.type) {
    case 'draw': {
      const p = participant(duel, operation.participantId)
      if (!Number.isInteger(operation.count) || operation.count < 0) {
        throw new CardStateError('Draw count must be a non-negative integer')
      }
      for (let i = 0; i < operation.count; i++) {
        const id = p.deck.shift()
        if (!id) {
          duel.status = 'completed'
          duel.winnerId = duel.participantOrder.find((candidate) => candidate !== p.id) ?? null
          duel.resultReason = 'deck-out'
          break
        }
        const card = instance(duel, id)
        card.zone = 'hand'
        card.faceUp = p.kind === 'player'
        p.hand.push(id)
      }
      break
    }
    case 'move': {
      const card = instance(duel, operation.instanceId)
      placeInZone(duel, card, operation.to, operation.slot)
      if (operation.faceUp !== undefined) card.faceUp = operation.faceUp
      break
    }
    case 'damage': {
      const p = participant(duel, operation.participantId)
      if (operation.amount < 0) throw new CardStateError('Damage cannot be negative')
      p.lifePoints = Math.max(0, p.lifePoints - operation.amount)
      break
    }
    case 'heal': {
      const p = participant(duel, operation.participantId)
      if (operation.amount < 0) throw new CardStateError('Healing cannot be negative')
      p.lifePoints += operation.amount
      break
    }
    case 'modify-stats': {
      const card = instance(duel, operation.instanceId)
      card.attackModifier += operation.attack
      card.defenseModifier += operation.defense
      break
    }
    case 'set-counter': {
      const card = instance(duel, operation.instanceId)
      if (!Number.isInteger(operation.amount) || operation.amount < 0) {
        throw new CardStateError('Counter amount must be a non-negative integer')
      }
      card.counters[operation.name] = operation.amount
      break
    }
    case 'create-card': {
      if (state.collection[operation.definition.id] || duel.instances[operation.definition.id]) {
        throw new CardStateError(`Duplicate card id: ${operation.definition.id}`)
      }
      participant(duel, operation.ownerId)
      state.collection[operation.definition.id] = operation.definition
      const card: CardInstance = {
        id: crypto.randomUUID(),
        definitionId: operation.definition.id,
        ownerId: operation.ownerId,
        controllerId: operation.ownerId,
        zone: operation.zone,
        faceUp: operation.zone !== 'deck' && operation.zone !== 'hand',
        battlePosition: operation.definition.type === 'monster' ? 'attack' : null,
        counters: {},
        attackModifier: 0,
        defenseModifier: 0,
        temporary: true,
      }
      duel.instances[card.id] = card
      placeInZone(duel, card, operation.zone)
      break
    }
    case 'add-precedent':
      if (state.precedents.some((p) => p.id === operation.precedent.id)) {
        throw new CardStateError(`Duplicate precedent id: ${operation.precedent.id}`)
      }
      state.precedents.push(operation.precedent)
      break
    case 'finish-duel':
      if (operation.winnerId !== null) participant(duel, operation.winnerId)
      duel.status = 'completed'
      duel.winnerId = operation.winnerId
      duel.resultReason = operation.reason
      break
  }
}

function validateState(state: CardCampaignState, ruling: CardRuling): void {
  const duel = state.currentDuel
  if (!duel) return
  const seen = new Set<string>()
  for (const p of Object.values(duel.participants)) {
    if (p.monsterField.length !== FIELD_SIZE || p.spellTrapField.length !== FIELD_SIZE) {
      throw new CardStateError('Fields must contain exactly five slots')
    }
    const zones: Array<[CardZone, string[]]> = [
      ['deck', p.deck],
      ['hand', p.hand],
      ['monster-field', p.monsterField.filter((id): id is string => id !== null)],
      ['spell-trap-field', p.spellTrapField.filter((id): id is string => id !== null)],
      ['graveyard', p.graveyard],
      ['banished', p.banished],
    ]
    for (const [zone, ids] of zones) {
      for (const id of ids) {
        if (seen.has(id)) throw new CardStateError(`Card appears in multiple zones: ${id}`)
        seen.add(id)
        const card = instance(duel, id)
        if (card.zone !== zone)
          throw new CardStateError(`Card zone does not match placement: ${id}`)
        if (!duel.participants[card.ownerId] || !duel.participants[card.controllerId]) {
          throw new CardStateError(`Card has an unknown owner or controller: ${id}`)
        }
        const fieldZone = zone === 'monster-field' || zone === 'spell-trap-field'
        if (fieldZone ? card.controllerId !== p.id : card.ownerId !== p.id) {
          throw new CardStateError(`Card is placed under the wrong participant: ${id}`)
        }
        if (!state.collection[card.definitionId]) {
          throw new CardStateError(`Card has an unknown definition: ${id}`)
        }
      }
    }
  }
  for (const id of Object.keys(duel.instances)) {
    if (!seen.has(id)) throw new CardStateError(`Card is not in any zone: ${id}`)
  }

  if (
    duel.status === 'completed' &&
    duel.resultReason === 'deck-out' &&
    ruling.exceptionReason?.trim() &&
    !duel.victoryOverrideUsed
  ) {
    duel.status = 'active'
    duel.winnerId = null
    duel.resultReason = undefined
    duel.victoryOverrideUsed = true
  }

  const defeated = Object.values(duel.participants).filter((p) => p.lifePoints <= 0)
  if (defeated.length > 0 && duel.status === 'active') {
    if (!ruling.exceptionReason?.trim() || duel.victoryOverrideUsed) {
      duel.status = 'completed'
      duel.winnerId = duel.participantOrder.find((id) => !defeated.some((p) => p.id === id)) ?? null
      duel.resultReason = 'life-points'
    } else {
      duel.victoryOverrideUsed = true
    }
  }
}

export function applyCardRuling(
  campaign: CardCampaignState,
  ruling: CardRuling,
): CardCampaignState {
  const next = clone(campaign)
  for (const operation of ruling.operations) applyOperation(next, operation)

  const duel = next.currentDuel
  if (duel?.status === 'active' && ruling.granularity === 'turn') {
    duel.turnNumber += 1
    applyOperation(next, { type: 'draw', participantId: duel.activeParticipantId, count: 1 })
    duel.phase = 'main'
  }
  validateState(next, ruling)
  next.lastRuling = clone(ruling)
  return next
}

export function createEmptyCampaign(): CardCampaignState {
  return {
    schemaVersion: 1,
    collection: {},
    playerCollection: [],
    playerDeck: [],
    precedents: [],
    currentDuel: null,
    lastRuling: null,
  }
}
