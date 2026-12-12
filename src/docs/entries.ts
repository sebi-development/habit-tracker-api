import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { entryParamsSchema, listEntriesQuerySchema, updateEntrySchema } from '../validation/entries.ts'
import { completeHabitSchema, habitParamsSchema } from '../validation/habits.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'

export const entrySchema = z.strictObject({
  id: z.uuid(),
  habitId: z.uuid(),
  completionDate: z.iso.datetime(),
  note: z.string().nullable(),
  createdAt: z.iso.datetime(),
}).meta({ id: 'Entry' })

const entryListResponseSchema = z.strictObject({
  entries: z.array(entrySchema),
}).meta({ id: 'EntryListResponse' })

const entryResponseSchema = z.strictObject({
  entry: entrySchema,
}).meta({ id: 'EntryResponse' })

const completeHabitResponseSchema = z.strictObject({
  message: z.string(),
  entry: entrySchema,
}).meta({ id: 'CompleteHabitResponse' })

export const entryPaths = {
  '/api/habits/{id}/complete': {
    post: {
      tags: ['Entries'],
      summary: 'Complete a habit',
      description: [
        'The body is optional. Without a completionDate the completion counts for now; a future date is a 400.',
        'A habit can be completed at most `targetCount` times per period (day, Monday-to-Sunday week or month, in your timezone).',
      ].join(' '),
      security: secured,
      requestParams: { path: habitParamsSchema },
      requestBody: { content: json(completeHabitSchema) },
      responses: {
        '201': { description: 'Completion saved', content: json(completeHabitResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
        '409': { ...errorResponses.conflict, description: 'The target for this period is already reached' },
      },
    },
  },
  '/api/habits/{id}/entries': {
    get: {
      tags: ['Entries'],
      summary: 'List the completions of a habit',
      description: [
        'Newest first. `from` is included, `to` is not, so from=2026-11-01&to=2026-12-01 is exactly November.',
        'A date without a time means midnight in your timezone; a timestamp needs an offset (write + as %2B in a URL).',
      ].join(' '),
      security: secured,
      requestParams: { path: habitParamsSchema, query: listEntriesQuerySchema },
      responses: {
        '200': { description: 'The completions', content: json(entryListResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
  '/api/habits/{id}/entries/{entryId}': {
    patch: {
      tags: ['Entries'],
      summary: 'Update a completion',
      description: 'Send at least one of note or completionDate.',
      security: secured,
      requestParams: { path: entryParamsSchema },
      requestBody: requiredBody(updateEntrySchema),
      responses: {
        '200': { description: 'Completion updated', content: json(entryResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
        '409': { ...errorResponses.conflict, description: 'The target for the new period is already reached' },
      },
    },
    delete: {
      tags: ['Entries'],
      summary: 'Delete a completion',
      security: secured,
      requestParams: { path: entryParamsSchema },
      responses: {
        '204': { description: 'Completion deleted' },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
} satisfies ZodOpenApiPathsObject
