import type { ErrorRequestHandler, RequestHandler } from 'express'
import { AppError } from '../utils/errors.ts'
import { getPgError, PG_FOREIGN_KEY_VIOLATION, PG_UNIQUE_VIOLATION } from '../utils/dbErrors.ts'
import { HTTP } from '../utils/httpStatus.ts'

const constraintMessages: Record<string, string> = {
  users_email_unique: 'Email already in use',
  users_username_unique: 'Username already in use',
  tags_user_id_name_idx: 'Tag name already in use',
  habit_tags_tag_id_tags_id_fk: 'One or more tags do not exist',
}

export const notFound: RequestHandler = (req, res) => {
  res.status(HTTP.NOT_FOUND).json({ error: `Route ${req.method} ${req.originalUrl} not found` })
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)

  const send = (status: number, error: string) => {
    res.status(status).json({ error })
  }

  if (err instanceof AppError) return send(err.statusCode, err.message)

  // Errors from express.json() (e.g. malformed JSON) carry a safe status.
  if (typeof err?.status === 'number' && err.expose) return send(err.status, err.message)

  const pg = getPgError(err)
  if (pg?.code === PG_UNIQUE_VIOLATION) {
    const message = constraintMessages[pg.constraint ?? ''] ?? 'Resource already exists'
    return send(HTTP.CONFLICT, message)
  }
  if (pg?.code === PG_FOREIGN_KEY_VIOLATION) {
    const message = constraintMessages[pg.constraint ?? ''] ?? 'Referenced resource does not exist'
    return send(HTTP.BAD_REQUEST, message)
  }

  // Unexpected: log everything, tell the client nothing internal.
  console.error(`${req.method} ${req.originalUrl} failed:`, err)
  send(HTTP.INTERNAL_SERVER_ERROR, 'Internal server error')
}
