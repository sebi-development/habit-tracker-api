import { z } from 'zod'

export const sessionParamsSchema = z.object({ id: z.uuid('Invalid session id') })
export type SessionParams = z.infer<typeof sessionParamsSchema>
