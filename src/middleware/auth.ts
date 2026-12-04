import type { Request, Response, NextFunction } from 'express'
import { verifyToken, type JwtPayload } from '../utils/jwt.ts'
import { AppError } from '../utils/errors.ts'
import { HTTP } from '../utils/httpStatus.ts'

// Same generics as express's Request, so controllers can type params and body:
// AuthenticatedRequest<HabitParams, unknown, UpdateHabitInput>
export interface AuthenticatedRequest<
  P = Record<string, string>,
  ResBody = unknown,
  ReqBody = unknown,
  ReqQuery = Request['query'],
> extends Request<P, ResBody, ReqBody, ReqQuery> {
  user?: JwtPayload
}

export const authenticateToken = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  const token = req.headers.authorization?.split(' ').at(1)

  if (!token) throw new AppError(HTTP.UNAUTHORIZED, 'Missing token')

  req.user = await verifyToken(token).catch(() => {
    throw new AppError(HTTP.UNAUTHORIZED, 'Invalid or expired token')
  })
  next()
}
