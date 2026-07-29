import { z } from 'zod'

const lorebookIdSchema = z.string().min(1)

// Descriptions copied verbatim from src/lib/services/ai/sdk/schemas/lorebook.ts:39-46.
const entrySchema = z.object({
  name: z.string().min(1).describe('The name/title of the lorebook entry'),
  type: z
    .enum(['character', 'location', 'item', 'faction', 'concept', 'event'])
    .describe('The category of this entry'),
  description: z.string().describe('Detailed description of the entry'),
  keywords: z.array(z.string()).optional().default([]).describe('Keywords that trigger this entry'),
  aliases: z.array(z.string()).optional().default([]).describe('Alternative names for this entry'),
  injectionMode: z
    .enum(['always', 'keyword', 'never'])
    .describe('When to inject this entry into context'),
  priority: z
    .number()
    .int()
    .optional()
    .default(10)
    .describe('Injection priority (higher = more important; 10 is typical).'),
})

export const lorebookCreateInputSchema = {
  name: z.string().min(1),
  description: z.string().optional(),
  tags: z.array(z.string()).optional().default([]),
}

export const lorebookUpdateInputSchema = {
  lorebookId: lorebookIdSchema,
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  tags: z.array(z.string()).optional(),
  favorite: z.boolean().optional(),
  metadata: z.record(z.unknown()).optional(),
}

export const lorebookDeleteInputSchema = { lorebookId: lorebookIdSchema }

export const entryCreateInputSchema = {
  lorebookId: lorebookIdSchema,
  entry: entrySchema,
}

export const entryUpdateInputSchema = {
  lorebookId: lorebookIdSchema,
  index: z.number().int().nonnegative(),
  entry: entrySchema.partial(),
}

export const entryDeleteInputSchema = {
  lorebookId: lorebookIdSchema,
  index: z.number().int().nonnegative(),
}

export const entryMergeInputSchema = {
  lorebookId: lorebookIdSchema,
  indices: z.array(z.number().int().nonnegative()).min(2),
  entry: entrySchema,
}
