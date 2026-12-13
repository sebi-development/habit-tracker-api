import { z } from 'zod'

// ── URL params: /api/habits/:id/entries/:entryId ──────────────────────────────────────────────────

export const entryParamsSchema = z.object({
  id: z.uuid('Invalid habit id'),
  entryId: z.uuid('Invalid entry id'),
})
export type EntryParams = z.infer<typeof entryParamsSchema>
// { id: string, entryId: string }

// ── Building block: the fields of one completion (also used by POST /api/habits/:id/complete) ─────

export const entryFieldsSchema = z.object({
  note: z.string().trim().min(1, 'Note cannot be empty').max(500),
  // z.string() first: z.coerce.date() alone turns null into 1 January 1970
  completionDate: z.string().meta({ format: 'date-time' }).pipe(z.coerce.date())
    .refine((date) => date <= new Date(), 'Completion date cannot be in the future'),
})

// ── PATCH /api/habits/:id/entries/:entryId ────────────────────────────────────────────────────────

export const updateEntrySchema = entryFieldsSchema
  .partial()
  .refine((body) => Object.keys(body).length > 0, 'Provide at least one field to update')
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>
// { note?: string, completionDate?: Date }   (at least one field)

// ── GET /api/habits/:id/entries (query string) ────────────────────────────────────────────────────

// Kept as strings: a plain date needs the user's timezone, so the controller turns it into a moment
const dateOrTimestamp = z.union(
  [z.iso.date(), z.iso.datetime({ offset: true })],
  'Use a date (2026-11-01) or a timestamp with an offset (2026-11-01T00:00:00Z)',
)

// Half-open range: `from` included, `to` excluded
export const listEntriesQuerySchema = z.object({
  from: dateOrTimestamp.optional(),
  to: dateOrTimestamp.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>
// { from?: string, to?: string, limit: number }
