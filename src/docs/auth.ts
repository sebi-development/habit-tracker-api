import { z } from 'zod'
import type { ZodOpenApiPathsObject } from 'zod-openapi'
import { changeEmailSchema, changePasswordSchema, insertUserSchema, loginSchema } from '../validation/auth.ts'
import { errorResponses, json, requiredBody, secured } from './common.ts'

const authUserSchema = z.strictObject({
  id: z.uuid(),
  email: z.string(),
  username: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  timezone: z.string(),
  createdAt: z.iso.datetime(),
}).meta({ id: 'AuthUser' })

const registerResponseSchema = z.strictObject({
  status: z.literal('success'),
  message: z.string(),
  user: authUserSchema,
  token: z.string(),
}).meta({ id: 'RegisterResponse' })

const loginResponseSchema = z.strictObject({
  message: z.string(),
  user: authUserSchema,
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
  '/api/auth/logout': {
    post: {
      tags: ['Auth'],
      summary: 'Log out this device',
      description: 'Ends the session behind this token, so the token stops working right away. Other devices stay logged in.',
      security: secured,
      responses: {
        '204': { description: 'Logged out' },
        '401': errorResponses.unauthorized,
      },
    },
  },
  '/api/auth/email': {
    put: {
      tags: ['Auth'],
      summary: 'Change my email',
      description: 'Confirmed with the current password. You log in with the new email from then on; no device is logged out.',
      security: secured,
      requestBody: requiredBody(changeEmailSchema),
      responses: {
        '204': { description: 'Email changed' },
        '400': { ...errorResponses.badRequest, description: 'Invalid input or wrong current password' },
        '401': errorResponses.unauthorized,
        '404': { ...errorResponses.notFound, description: 'The account no longer exists' },
        '409': { ...errorResponses.conflict, description: 'Email already in use' },
      },
    },
  },
  '/api/auth/password': {
    put: {
      tags: ['Auth'],
      summary: 'Change my password',
      description: 'The new password must differ from the current one. Logs out all your other devices; this one stays logged in.',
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
