import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { BROWSERS, DEVICE_TYPES, OSES } from '../utils/device.ts'
import { sessionParamsSchema } from '../validation/sessions.ts'
import { errorResponses, json, secured } from './common.ts'

export const sessionSchema = z.strictObject({
  id: z.uuid(),
  os: z.enum(OSES),
  browser: z.enum(BROWSERS),
  type: z.enum(DEVICE_TYPES),
  ip: z.string().nullable(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  current: z.boolean(),
}).meta({ id: 'Session' })

const sessionListResponseSchema = z.strictObject({
  sessions: z.array(sessionSchema),
}).meta({ id: 'SessionListResponse' })

export const sessionPaths = {
  '/api/auth/sessions': {
    get: {
      tags: ['Sessions'],
      summary: 'List my logged-in devices',
      description: 'Active sessions only, newest first. `current` marks the device making this request. '
        + '`lastUsedAt` is only refreshed when it is more than 10 minutes old, so it is accurate to about 10 minutes. '
        + 'Device names come from the User-Agent header, which the client controls: for display only.',
      security: secured,
      responses: {
        '200': { description: 'My devices', content: json(sessionListResponseSchema) },
        '401': errorResponses.unauthorized,
      },
    },
    delete: {
      tags: ['Sessions'],
      summary: 'Log out all my other devices',
      description: 'Their tokens stop working at once; the device making this request stays logged in. '
        + 'Succeeds also when there is no other device.',
      security: secured,
      responses: {
        '204': { description: 'Other devices logged out' },
        '401': errorResponses.unauthorized,
      },
    },
  },
  '/api/auth/sessions/{id}': {
    delete: {
      tags: ['Sessions'],
      summary: 'Log out one of my devices',
      description: 'The device\'s token stops working at once. Deleting the current session is the same as logging out.',
      security: secured,
      requestParams: { path: sessionParamsSchema },
      responses: {
        '204': { description: 'Device logged out' },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
} satisfies ZodOpenApiPathsObject
