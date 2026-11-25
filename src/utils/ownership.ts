import { and, eq, type AnyColumn } from 'drizzle-orm'

// Any table with an `id` and a `userId` column (habits, tags, ...). Only the shape matters.
type OwnedTable = { id: AnyColumn; userId: AnyColumn }

// Only match rows the authenticated user owns. For anyone else's row the query finds nothing,
// so callers answer 404 (or a generic 400) and don't reveal that it exists.
//
//   ownedBy(habits, id, userId)   ->   WHERE habits.id = id AND habits.user_id = userId
//   ownedBy(tags, id, userId)     ->   WHERE tags.id = id AND tags.user_id = userId
export const ownedBy = (table: OwnedTable, id: string, userId: string) =>
  and(eq(table.id, id), eq(table.userId, userId))
