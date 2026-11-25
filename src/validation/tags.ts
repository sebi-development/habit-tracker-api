import { z } from 'zod'

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(50),
  // A hash and six hex digits, like #6b7280 (the column is varchar(7)).
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must look like #rrggbb').optional(),
})
export type CreateTagInput = z.infer<typeof createTagSchema>

export const tagParamsSchema = z.object({ id: z.uuid('Invalid tag id') })
export type TagParams = z.infer<typeof tagParamsSchema>

export const updateTagSchema = createTagSchema.partial().refine(
  (body) => Object.keys(body).length > 0, 'Provide at least one field to update')

export type UpdateTagInput = z.infer<typeof updateTagSchema>