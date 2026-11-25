import { z } from 'zod'

export const entryParamsSchema = z.object({
  id: z.uuid('Invalid habit id'),
  entryId: z.uuid('Invalid entry id'),
})
export type EntryParams = z.infer<typeof entryParamsSchema>

// The range is half-open: `from` is included, `to` is not (see the API docs).
export const listEntriesQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
}).refine(
  // A rule about TWO fields has to be checked on the whole object, not on one field.
  (query) => !query.from || !query.to || query.from <= query.to,
  'from must not be after to',
)
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>
