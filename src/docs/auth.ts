import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { changePasswordSchema, insertUserSchema, loginSchema } from '../validation/auth.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'

const loginUserSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  username: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  createdAt: z.iso.datetime(),
}).meta({ id: 'LoginUser' })

const registeredUserSchema = loginUserSchema.extend({
  timezone: z.string(),
}).meta({ id: 'RegisteredUser' })

const registerResponseSchema = z.strictObject({
  status: z.literal('success'),
  message: z.string(),
  user: registeredUserSchema,
  token: z.string(),
}).meta({ id: 'RegisterResponse' })

const loginResponseSchema = z.strictObject({
  message: z.string(),
  user: loginUserSchema,
  token: z.string(),
}).meta({ id: 'LoginResponse' })

export const authPaths = {
  '/api/auth/register': {
    post: {
      tags: ['Auth'],
      summary: 'Create an account',
      description: 'The password may be at most 72 bytes. The timezone is an IANA name such as Europe/Bratislava.',
      requestBody: requiredBody(insertUserSchema),
      responses: {
        '201': { description: 'Account created, already logged in', content: json(registerResponseSchema) },
        '400': errorResponses.badRequest,
        '409': { ...errorResponses.conflict, description: 'Email or username already in use' },
      },
    },
  },
  '/api/auth/login': {
    post: {
      tags: ['Auth'],
      summary: 'Log in',
      description: 'With either the email or the username.',
      requestBody: requiredBody(loginSchema),
      responses: {
        '200': { description: 'Logged in', content: json(loginResponseSchema) },
        '400': errorResponses.badRequest,
        '401': { ...errorResponses.unauthorized, description: 'Invalid credentials' },
      },
    },
  },
  '/api/auth/password': {
    put: {
      tags: ['Auth'],
      summary: 'Change my password',
      description: 'The new password must differ from the current one. Existing tokens stay valid.',
      security: secured,
      requestBody: requiredBody(changePasswordSchema),
      responses: {
        '204': { description: 'Password changed' },
        '400': { ...errorResponses.badRequest, description: 'Invalid input or wrong current password' },
        '401': errorResponses.unauthorized,
        '404': { ...errorResponses.notFound, description: 'The account no longer exists' },
      },
    },
  },
} satisfies ZodOpenApiPathsObject
