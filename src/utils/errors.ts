import { HTTP, type HttpStatus } from './httpStatus.ts'

// Throw this anywhere in a request (controller, middleware, transaction) for an
// expected failure; the global errorHandler turns it into a JSON response.
export class AppError extends Error {
  readonly statusCode: HttpStatus

  constructor(statusCode: HttpStatus, message: string) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
  }
}

export const notFoundError = (resource: 'Entry' | 'Habit' | 'Session' | 'Tag' | 'User') =>
  new AppError(HTTP.NOT_FOUND, `${resource} not found`)
