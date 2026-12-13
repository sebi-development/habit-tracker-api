import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { FREQUENCIES } from '../db/schema.ts'
import { createHabitSchema, habitParamsSchema, listHabitsQuerySchema, updateHabitSchema } from '../validation/habits.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'
import { entrySchema } from './entries.ts'
import { tagSchema } from './tags.ts'

const habitSchema = z.strictObject({
  id: z.uuid(),
  userId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  frequency: z.enum(FREQUENCIES),
  targetCount: z.number().int().nullable(),
  isActive: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).meta({ id: 'Habit' })

const habitWithTagsSchema = habitSchema.extend({
  tags: z.array(tagSchema),
}).meta({ id: 'HabitWithTags' })

const habitDetailSchema = habitWithTagsSchema.extend({
  entries: z.array(entrySchema),
}).meta({ id: 'HabitDetail' })

const habitListResponseSchema = z.strictObject({
  habits: z.array(habitWithTagsSchema),
  pagination: z.strictObject({
    limit: z.number().int(),
    hasMore: z.boolean(),
    nextCursor: z.uuid().nullable(),
  }),
}).meta({ id: 'HabitListResponse' })

const habitResponseSchema = z.strictObject({
  message: z.string(),
  habit: habitSchema,
}).meta({ id: 'HabitResponse' })

const habitDetailResponseSchema = z.strictObject({
  habit: habitDetailSchema,
}).meta({ id: 'HabitDetailResponse' })

const statsResponseSchema = z.strictObject({
  stats: z.strictObject({
    currentStreak: z.number().int(),
    longestStreak: z.number().int(),
    completionsThisPeriod: z.number().int(),
    totalCompletions: z.number().int(),
    lastCompletedAt: z.iso.datetime().nullable(),
  }),
}).meta({ id: 'StatsResponse' })

export const habitPaths = {
  '/api/habits': {
    get: {
      tags: ['Habits'],
      summary: 'List my habits',
      description: 'For the next page, send `nextCursor` back as `cursor` with the same filters and sorting. Stop when `hasMore` is false.',
      security: secured,
      requestParams: { query: listHabitsQuerySchema },
      responses: {
        '200': { description: 'One page of habits', content: json(habitListResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
      },
    },
    post: {
      tags: ['Habits'],
      summary: 'Create a habit',
      description: 'tagIds must be your own tags. The response does not include the tags.',
      security: secured,
      requestBody: requiredBody(createHabitSchema),
      responses: {
        '201': { description: 'Habit created', content: json(habitResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
      },
    },
  },
  '/api/habits/{id}': {
    get: {
      tags: ['Habits'],
      summary: 'Get a habit',
      description: 'With its tags and its 30 most recent completions.',
      security: secured,
      requestParams: { path: habitParamsSchema },
      responses: {
        '200': { description: 'The habit', content: json(habitDetailResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
    patch: {
      tags: ['Habits'],
      summary: 'Update a habit',
      description: 'Send at least one field. tagIds replaces all tags ([] removes them); leave it out to keep them.',
      security: secured,
      requestParams: { path: habitParamsSchema },
      requestBody: requiredBody(updateHabitSchema),
      responses: {
        '200': { description: 'Habit updated', content: json(habitResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
    delete: {
      tags: ['Habits'],
      summary: 'Delete a habit',
      description: 'Deletes its completions too. The tags stay.',
      security: secured,
      requestParams: { path: habitParamsSchema },
      responses: {
        '204': { description: 'Habit deleted' },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
  '/api/habits/{id}/stats': {
    get: {
      tags: ['Habits'],
      summary: 'Streaks and totals of a habit',
      description: [
        'A period is a day, a Monday-to-Sunday week or a calendar month in your timezone, depending on the frequency.',
        'It is done once it has `targetCount` completions, and a streak is a run of done periods.',
        'The current period does not break a streak while it is not done yet.',
        'Changing the timezone, frequency or target recalculates the whole history.',
      ].join(' '),
      security: secured,
      requestParams: { path: habitParamsSchema },
      responses: {
        '200': { description: 'The statistics', content: json(statsResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
} satisfies ZodOpenApiPathsObject
