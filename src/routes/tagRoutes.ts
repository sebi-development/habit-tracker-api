import { Router } from "express";
import { validateBody, validateParams } from "../middleware/validation.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { createTag, deleteTag, listTags, updateTag } from "../controllers/tagController.ts";
import { createTagSchema, tagParamsSchema, updateTagSchema } from "../validation/tags.ts";

const router = Router()

router.use(authenticateToken)

router.get('/', listTags)
router.post('/', validateBody(createTagSchema), createTag)
router.patch('/:id', validateParams(tagParamsSchema), validateBody(updateTagSchema), updateTag)
router.delete('/:id', validateParams(tagParamsSchema), deleteTag)

export default router
