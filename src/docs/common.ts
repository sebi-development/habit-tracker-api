import { z } from 'zod'

export const errorSchema = z.strictObject({
  error: z.string(),
}).meta({ id: 'Error' })

export const validationErrorSchema = z.strictObject({
  error: z.string(),
  details: z.array(z.strictObject({ field: z.string(), message: z.string() })),
}).meta({ id: 'ValidationError' })

export const json = <T extends z.ZodType>(schema: T) => ({ 'application/json': { schema } })

// OpenAPI treats a body as optional unless it says `required`
export const requiredBody = <T extends z.ZodType>(schema: T) => ({ required: true, content: json(schema) })

export const secured = [{ bearerAuth: [] }]

export const errorResponses = {
  // `details` only comes from the Zod middleware; malformed JSON and controller checks send just `error`
  badRequest: { description: 'Invalid input', content: json(z.union([validationErrorSchema, errorSchema])) },
  unauthorized: { description: 'Missing, invalid or expired token, or the session was logged out', content: json(errorSchema) },
  forbidden: { description: 'Not allowed for this user', content: json(errorSchema) },
  notFound: { description: 'Not found (or not yours)', content: json(errorSchema) },
  conflict: { description: 'Conflict with existing data', content: json(errorSchema) },
}
