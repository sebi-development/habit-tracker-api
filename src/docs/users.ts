import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { deleteUserSchema, listUsersQuerySchema, updateUserSchema, userParamsSchema } from '../validation/users.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'

const publicUserSchema = z.strictObject({
  id: z.uuid(),
  username: z.string(),
  createdAt: z.iso.datetime(),
}).meta({ id: 'PublicUser' })

const profileSchema = z.strictObject({
  id: z.uuid(),
  username: z.string(),
  email: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  timezone: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).meta({ id: 'Profile' })

const userListResponseSchema = z.strictObject({
  users: z.array(publicUserSchema),
  pagination: z.strictObject({
    limit: z.number().int(),
    offset: z.number().int(),
    total: z.number().int(),
  }),
}).meta({ id: 'UserListResponse' })

const userResponseSchema = z.strictObject({
  user: z.union([profileSchema, publicUserSchema]),
}).meta({ id: 'UserResponse' })

const profileResponseSchema = z.strictObject({
  message: z.string(),
  user: profileSchema,
}).meta({ id: 'ProfileResponse' })

export const userPaths = {
  '/api/users': {
    get: {
      tags: ['Users'],
      summary: 'List users',
      description: 'Public fields only, sorted by username.',
      security: secured,
      requestParams: { query: listUsersQuerySchema },
      responses: {
        '200': { description: 'One page of users', content: json(userListResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
      },
    },
  },
  '/api/users/{id}': {
    get: {
      tags: ['Users'],
      summary: 'Get a user',
      description: 'Your own id returns the full profile, any other id only the public fields.',
      security: secured,
      requestParams: { path: userParamsSchema },
      responses: {
        '200': { description: 'The user', content: json(userResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '404': { ...errorResponses.notFound, description: 'User not found' },
      },
    },
    put: {
      tags: ['Users'],
      summary: 'Update my profile',
      description: 'Send at least one field. The password has its own route, PUT /api/auth/password.',
      security: secured,
      requestParams: { path: userParamsSchema },
      requestBody: requiredBody(updateUserSchema),
      responses: {
        '200': { description: 'Profile updated', content: json(profileResponseSchema) },
        '400': errorResponses.badRequest,
        '401': errorResponses.unauthorized,
        '403': { ...errorResponses.forbidden, description: 'You can only update your own profile' },
        '404': { ...errorResponses.notFound, description: 'The account no longer exists' },
        '409': { ...errorResponses.conflict, description: 'Email or username already in use' },
      },
    },
    delete: {
      tags: ['Users'],
      summary: 'Delete my account',
      description: 'Confirmed with the current password. Deletes all habits, completions and tags too, and logs out every device.',
      security: secured,
      requestParams: { path: userParamsSchema },
      requestBody: requiredBody(deleteUserSchema),
      responses: {
        '204': { description: 'Account deleted' },
        '400': { ...errorResponses.badRequest, description: 'Invalid input or wrong current password' },
        '401': errorResponses.unauthorized,
        '403': { ...errorResponses.forbidden, description: 'You can only delete your own account' },
        '404': { ...errorResponses.notFound, description: 'The account no longer exists' },
      },
    },
  },
} satisfies ZodOpenApiPathsObject
