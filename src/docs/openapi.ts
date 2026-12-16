import { createDocument, type ZodOpenApiPathsObject } from 'zod-openapi'
import { authPaths } from './auth.ts'
import { sessionPaths } from './sessions.ts'
import { entryPaths } from './entries.ts'
import { habitPaths } from './habits.ts'
import { healthPaths } from './health.ts'
import { tagPaths } from './tags.ts'
import { userPaths } from './users.ts'

// Exported on its own (not only inside the document) so the contract tests can reach the Zod schemas
export const paths = {
  ...healthPaths,
  ...authPaths,
  ...sessionPaths,
  ...userPaths,
  ...habitPaths,
  ...entryPaths,
  ...tagPaths,
} satisfies ZodOpenApiPathsObject

export const openApiDocument = createDocument({
  openapi: '3.1.0',
  info: {
    title: 'Habit Tracker API',
    version: '1.0.0',
    description: 'Every /api route can also answer 429 (too many requests) and 500, both with an Error body.',
  },
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths,
})
