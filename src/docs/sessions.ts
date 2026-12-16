import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { BROWSERS, DEVICE_TYPES, OSES } from '../utils/device.ts'
import { errorResponses, json, secured } from './common.ts'

export const sessionSchema = z.strictObject({
  id: z.uuid(),
  os: z.enum(OSES),
  browser: z.enum(BROWSERS),
  type: z.enum(DEVICE_TYPES),
  ip: z.string().nullable(),
  createdAt: z.iso.datetime(),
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
        + 'Device names come from the User-Agent header, which the client controls: for display only.',
      security: secured,
      responses: {
        '200': { description: 'My devices', content: json(sessionListResponseSchema) },
        '401': errorResponses.unauthorized,
      },
    },
  },
} satisfies ZodOpenApiPathsObject
