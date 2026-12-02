import { z } from 'zod'

export const entryParamsSchema = z.object({
  id: z.uuid('Invalid habit id'),
  entryId: z.uuid('Invalid entry id'),
})
export type EntryParams = z.infer<typeof entryParamsSchema>

// A date ('2026-11-01') or an exact timestamp ('2026-11-01T00:00:00Z'). They stay strings here: a
// date only becomes a moment once the user's timezone is known, which happens in the controller.
// A timestamp without an offset is rejected, because it could mean a different moment anywhere.
const dateOrTimestamp = z.union(
  [z.iso.date(), z.iso.datetime({ offset: true })],
  'Use a date (2026-11-01) or a timestamp with an offset (2026-11-01T00:00:00Z)',
)

// The range is half-open: `from` is included, `to` is not (see the API docs).
export const listEntriesQuerySchema = z.object({
  from: dateOrTimestamp.optional(),
  to: dateOrTimestamp.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export type ListEntriesQuery = z.infer<typeof listEntriesQuerySchema>
