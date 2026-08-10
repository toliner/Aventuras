import { z } from 'zod'

const cardTypeSchema = z.enum(['monster', 'spell', 'trap'])
const zoneSchema = z.enum([
  'deck',
  'hand',
  'monster-field',
  'spell-trap-field',
  'graveyard',
  'banished',
])

export const cardDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: cardTypeSchema,
  printedEffect: z.string().min(1),
  attack: z.number().int().nonnegative().optional(),
  defense: z.number().int().nonnegative().optional(),
  tags: z.array(z.string()),
  origin: z.enum(['generated', 'manual', 'manifested']),
})

const precedentSchema = z.object({
  id: z.string().min(1),
  subjectCardId: z.string().optional(),
  statement: z.string().min(1),
  scope: z.enum(['duel', 'campaign']),
  createdAtEntryId: z.string().optional(),
})

export const cardOperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('draw'), participantId: z.string(), count: z.number().int().min(0) }),
  z.object({
    type: z.literal('move'),
    instanceId: z.string(),
    to: zoneSchema,
    slot: z.number().int().min(0).max(4).optional(),
    faceUp: z.boolean().optional(),
  }),
  z.object({ type: z.literal('damage'), participantId: z.string(), amount: z.number().min(0) }),
  z.object({ type: z.literal('heal'), participantId: z.string(), amount: z.number().min(0) }),
  z.object({
    type: z.literal('modify-stats'),
    instanceId: z.string(),
    attack: z.number().int(),
    defense: z.number().int(),
  }),
  z.object({
    type: z.literal('set-counter'),
    instanceId: z.string(),
    name: z.string(),
    amount: z.number().int().min(0),
  }),
  z.object({
    type: z.literal('create-card'),
    definition: cardDefinitionSchema,
    ownerId: z.string(),
    zone: zoneSchema,
  }),
  z.object({ type: z.literal('add-precedent'), precedent: precedentSchema }),
  z.object({
    type: z.literal('finish-duel'),
    winnerId: z.string().nullable(),
    reason: z.enum(['life-points', 'deck-out', 'special', 'draw']),
  }),
])

export const cardRulingSchema = z.object({
  id: z.string().min(1),
  granularity: z.enum(['action', 'combo', 'turn']),
  interpretation: z.string().min(1),
  acceptedEffects: z.array(z.string()),
  opponentResponse: z.string().optional(),
  operations: z.array(cardOperationSchema),
  narrationBrief: z.string().min(1),
  exceptionReason: z.string().optional(),
})

export const generatedDeckSchema = z.object({
  name: z.string().min(1),
  cards: z.array(cardDefinitionSchema).length(20),
})

export type GeneratedDeck = z.infer<typeof generatedDeckSchema>
