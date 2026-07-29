import { z } from 'zod'

// Descriptions copied verbatim from src/lib/services/ai/sdk/schemas/classifier.ts:15-47.
const visualDescriptorsSchema = z.object({
  face: z.string().describe('Skin tone, facial features, expression, age indicators').optional(),
  hair: z
    .string()
    .describe('Color, length, style, texture (e.g., "wavy auburn hair to shoulders")')
    .optional(),
  eyes: z.string().describe('Color, shape, notable features (e.g., "sharp green eyes")').optional(),
  build: z
    .string()
    .describe('Height, body type, posture (e.g., "tall and lean", "broad-shouldered")')
    .optional(),
  clothing: z
    .string()
    .describe('Full outfit description (e.g., "worn leather armor over gray tunic")')
    .optional(),
  accessories: z
    .string()
    .describe('Jewelry, weapons, bags, distinctive items (e.g., "silver pendant, sword at hip")')
    .optional(),
  distinguishing: z
    .string()
    .describe('Scars, tattoos, birthmarks if any (e.g., "scar across left cheek")')
    .optional(),
})

// Descriptions copied verbatim from src/lib/services/ai/sdk/schemas/vault.ts:34-60.
const npcSchema = z.object({
  name: z.string().describe('NPC name'),
  role: z.string().describe('Role in the scenario (e.g., antagonist, mentor, shopkeeper)'),
  description: z.string().describe('Brief description of the NPC'),
  relationship: z.string().describe('Relationship to the protagonist'),
  traits: z.array(z.string()).describe('Personality traits'),
})

const characterFields = {
  description: z.string().nullable().optional(),
  traits: z.array(z.string()).optional(),
  visualDescriptors: visualDescriptorsSchema.optional(),
  portrait: z.string().min(1).nullable().optional(),
  tags: z.array(z.string()).optional(),
  favorite: z.boolean().optional(),
}

const scenarioFields = {
  description: z.string().nullable().optional(),
  settingSeed: z.string().min(1).optional(),
  npcs: z.array(npcSchema).optional(),
  primaryCharacterName: z.string().optional(),
  firstMessage: z.string().nullable().optional(),
  alternateGreetings: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  favorite: z.boolean().optional(),
}

export const characterCreateInputSchema = {
  name: z.string().min(1),
  ...characterFields,
}

export const characterUpdateInputSchema = {
  characterId: z.string().min(1),
  name: z.string().min(1).optional(),
  ...characterFields,
  metadata: z.record(z.unknown()).optional(),
}

export const characterDeleteInputSchema = { characterId: z.string().min(1) }

export const scenarioCreateInputSchema = {
  name: z.string().min(1),
  settingSeed: z.string().min(1),
  description: z.string().nullable().optional(),
  primaryCharacterName: z.string().optional(),
  firstMessage: z.string().nullable().optional(),
  alternateGreetings: z.array(z.string()).optional(),
  npcs: z.array(npcSchema).optional(),
  tags: z.array(z.string()).optional(),
  favorite: z.boolean().optional(),
}

export const scenarioUpdateInputSchema = {
  scenarioId: z.string().min(1),
  name: z.string().min(1).optional(),
  ...scenarioFields,
  metadata: z.record(z.unknown()).optional(),
}

export const scenarioDeleteInputSchema = { scenarioId: z.string().min(1) }

export const npcAddInputSchema = {
  scenarioId: z.string().min(1),
  npc: npcSchema,
}

export const npcUpdateInputSchema = {
  scenarioId: z.string().min(1),
  index: z.number().int().nonnegative(),
  npc: npcSchema,
}

export const npcRemoveInputSchema = {
  scenarioId: z.string().min(1),
  index: z.number().int().nonnegative(),
}
