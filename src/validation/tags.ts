import { z } from 'zod'

// ── URL params: /api/tags/:id ─────────────────────────────────────────────────────────────────────

export const tagParamsSchema = z.object({ id: z.uuid('Invalid tag id') })
export type TagParams = z.infer<typeof tagParamsSchema>
// { id: string }

// ── POST /api/tags ────────────────────────────────────────────────────────────────────────────────

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(50),
  // the column is varchar(7)
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Color must look like #rrggbb').optional(),
})
export type CreateTagInput = z.infer<typeof createTagSchema>
// { name: string, color?: string }

// ── PATCH /api/tags/:id ───────────────────────────────────────────────────────────────────────────

export const updateTagSchema = createTagSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateTagInput = z.infer<typeof updateTagSchema>
// { name?: string, color?: string }   (at least one)
