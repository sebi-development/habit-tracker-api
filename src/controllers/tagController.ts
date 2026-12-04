import type { Response } from 'express'
import type { AuthenticatedRequest } from '../middleware/auth.ts'
import db from '../db/connection.ts'
import { tags } from '../db/schema.ts'
import type { CreateTagInput, TagParams, UpdateTagInput } from '../validation/tags.ts'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { ownedBy } from '../utils/ownership.ts'
import { AppError } from '../utils/errors.ts'
import { HTTP } from '../utils/httpStatus.ts'

export const createTag = async (
  req: AuthenticatedRequest<{}, unknown, CreateTagInput>,
  res: Response
) => {
  // The owner comes from the token, never from the body. A duplicate name for the same user is a
  // unique violation, which the error handler turns into 409.
  const [tag] = await db.insert(tags).values({ ...req.body, userId: req.user!.id }).returning()

  res.status(HTTP.CREATED).json({
    message: 'Tag created',
    tag
  })
}

export const listTags = async (req: AuthenticatedRequest, res: Response) => {
  const userTags = await db
    .select()
    .from(tags)
    .where(eq(tags.userId, req.user!.id))
    .orderBy(asc(tags.name))

  res.json({ tags: userTags })
}

export const deleteTag = async (req: AuthenticatedRequest<TagParams>, res: Response): Promise<void> => {
  const [deletedTag] = await db.delete(tags).where(ownedBy(tags, req.params.id, req.user!.id)).returning({ id: tags.id })

  if (!deletedTag) throw new AppError(HTTP.NOT_FOUND, 'Tag not found')

  res.status(HTTP.NO_CONTENT).send()
}

export const updateTag = async (req: AuthenticatedRequest<TagParams, unknown, UpdateTagInput>, res: Response) => {
  const { id } = req.params

  const [updatedTag] = await db
    .update(tags)
    .set({ ...req.body, updatedAt: new Date() })
    .where(ownedBy(tags, id, req.user!.id))
    .returning()

  if (!updatedTag) throw new AppError(HTTP.NOT_FOUND, 'Tag not found')

  res.json({ message: 'Tag updated', tag: updatedTag })
}
