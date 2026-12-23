import { pgTable, uuid, varchar, timestamp, text, boolean, integer, index, uniqueIndex, pgEnum, inet } from 'drizzle-orm/pg-core'
import { relations } from 'drizzle-orm'

export const FREQUENCIES = ['daily', 'weekly', 'monthly'] as const
export type Frequency = (typeof FREQUENCIES)[number]

export const frequencyEnum = pgEnum('frequency', FREQUENCIES)

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  username: varchar('username', { length: 50 }).notNull().unique(),
  password: varchar('password', { length: 255 }).notNull(),
  firstName: varchar('first_name', { length: 50 }),
  lastName: varchar('last_name', { length: 50 }),
  timezone: varchar('timezone', { length: 64 }).default('UTC').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
})

export const habits = pgTable('habits', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  name: varchar('name', { length: 100 }).notNull(),
  description: text('description'),
  frequency: frequencyEnum('frequency').notNull(),
  targetCount: integer('target_count').default(1),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull()
}, (table) => [
  index('habits_user_id_created_at_idx').on(table.userId, table.createdAt.desc().nullsFirst()),
])

export const entries = pgTable('entries', {
  id: uuid('id').primaryKey().defaultRandom(),
  habitId: uuid('habit_id').references(() => habits.id, {
    onDelete: 'cascade'
  }).notNull(),
  completionDate: timestamp('completion_date', { withTimezone: true }).defaultNow().notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index('entries_habit_id_completion_date_idx').on(table.habitId, table.completionDate.desc().nullsFirst()),
])

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  ip: inet('ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).defaultNow().notNull(),
  userAgent: text('user_agent').notNull(),
  userId: uuid('user_id').references(() => users.id, {
    onDelete: 'cascade'
  }).notNull()
}, (table) => [
  index('sessions_user_id_idx').on(table.userId),
])

export const scheduledJobs = pgTable('scheduled_jobs', {
  name: text('name').primaryKey(),
  nextRunAt: timestamp('next_run_at', { withTimezone: true }).notNull(),
  lastStartedAt: timestamp('last_started_at', { withTimezone: true }).notNull(),
  lastFinishedAt: timestamp('last_finished_at', { withTimezone: true }),
  lastError: text('last_error'),
})

export const tags = pgTable('tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 50 }).notNull(),
  color: varchar('color', { length: 7 }).default('#6b7280'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  userId: uuid('user_id').references(() => users.id, {
    onDelete: 'cascade'
  }).notNull()
}, (table) => [
  uniqueIndex('tags_user_id_name_idx').on(table.userId, table.name),
])

export const habitTags = pgTable('habit_tags', {
  id: uuid('id').primaryKey().defaultRandom(),
  habitId: uuid('habit_id').references(() => habits.id, {
    onDelete: 'cascade'
  }).notNull(),
  tagId: uuid('tag_id').references(() => tags.id, {
    onDelete: 'cascade'
  }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  uniqueIndex('habit_tags_habit_id_tag_id_idx').on(table.habitId, table.tagId),
  index('habit_tags_tag_id_idx').on(table.tagId),
])

export const userRelations = relations(users, ({ many }) => ({
  habits: many(habits),
  tags: many(tags),
  sessions: many(sessions)
}))

export const habitsRelations = relations(habits, ({ one, many }) => ({
  user: one(users, {
    fields: [habits.userId],
    references: [users.id],
  }),
  entries: many(entries),
  habitTags: many(habitTags)
}))

export const entriesRelations = relations(entries, ({ one }) => ({
  habit: one(habits, {
    fields: [entries.habitId],
    references: [habits.id]
  }),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] })
}))

export const tagsRelations = relations(tags, ({ one, many }) => ({
  habitTags: many(habitTags),
  user: one(users, { fields: [tags.userId], references: [users.id] })
}))

export const habitTagsRelations = relations(habitTags, ({ one }) => ({
  habit: one(habits, {
    fields: [habitTags.habitId],
    references: [habits.id]
  }),
  tag: one(tags, {
    fields: [habitTags.tagId],
    references: [tags.id]
  }),
}))

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Habit = typeof habits.$inferSelect
export type NewHabit = typeof habits.$inferInsert
export type Entry = typeof entries.$inferSelect
export type Session = typeof sessions.$inferSelect
export type Tag = typeof tags.$inferSelect
export type HabitTag = typeof habitTags.$inferSelect
