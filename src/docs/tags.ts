import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { createTagSchema, tagParamsSchema, updateTagSchema } from '../validation/tags.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'

export const tagSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  color: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  userId: z.uuid(),
}).meta({ id: 'Tag' })

const tagResponseSchema = z.strictObject({
  message: z.string(),
  tag: tagSchema,
}).meta({ id: 'TagResponse' })

const tagListResponseSchema = z.strictObject({
  tags: z.array(tagSchema),
}).meta({ id: 'TagListResponse' })

export const tagPaths = {
  '/api/tags': {
    get: {
      tags: ['Tags'],
      summary: 'List my tags',
      description: 'Only your own tags, sorted by name.',
      security: secured,
      responses: {
        '200': { description: 'My tags', content: json(tagListResponseSchema) },
        '401': errorResponses.unauthorized,
      },
    },
    post: {
      tags: ['Tags'],
      summary: 'Create a tag',
      description: 'Names are unique per user and case-sensitive. Without a color the default #6b7280 is used.',
      security: secured,
      requestBody: requiredBody(createTagSchema),
      responses: {
        '201': { description: 'Tag created', content: json(tagResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '409': { ...errorResponses.conflict, description: 'You already have a tag with this name' },
      },
    },
  },
  '/api/tags/{id}': {
    patch: {
      tags: ['Tags'],
      summary: 'Update a tag',
      description: 'Send at least one of name or color.',
      security: secured,
      requestParams: { path: tagParamsSchema },
      requestBody: requiredBody(updateTagSchema),
      responses: {
        '200': { description: 'Tag updated', content: json(tagResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
        '409': { ...errorResponses.conflict, description: 'You already have a tag with this name' },
      },
    },
    delete: {
      tags: ['Tags'],
      summary: 'Delete a tag',
      description: 'Removes the tag from every habit that uses it. The habits stay.',
      security: secured,
      requestParams: { path: tagParamsSchema },
      responses: {
        '204': { description: 'Tag deleted' },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': errorResponses.notFound,
      },
    },
  },
} satisfies ZodOpenApiPathsObject
