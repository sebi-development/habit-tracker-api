import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { errorSchema, json } from './common.ts'

const livenessSchema = z.strictObject({
  status: z.literal('ok'),
  uptime: z.number().int(),
  timestamp: z.iso.datetime(),
}).meta({ id: 'Liveness' })

const readinessSchema = z.strictObject({
  status: z.literal('ok'),
  database: z.literal('up'),
  timestamp: z.iso.datetime(),
}).meta({ id: 'Readiness' })

export const healthPaths = {
  '/health': {
    get: {
      tags: ['Health'],
      summary: 'Is the process up?',
      responses: {
        '200': { description: 'Alive', content: json(livenessSchema) },
      },
    },
  },
  '/health/ready': {
    get: {
      tags: ['Health'],
      summary: 'Can it serve requests?',
      description: 'Also checks the database connection.',
      responses: {
        '200': { description: 'Ready', content: json(readinessSchema) },
        '503': { description: 'Database unavailable', content: json(errorSchema) },
      },
    },
  },
} satisfies ZodOpenApiPathsObject
