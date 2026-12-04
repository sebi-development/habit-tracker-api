import { Router } from "express";
import { authenticateToken } from "../middleware/auth.ts";
import { validateBody, validateParams, validateQuery } from "../middleware/validation.ts";
import { deleteUser, getUser, listUsers, updateUser } from "../controllers/userController.ts";
import { deleteUserSchema, listUsersQuerySchema, updateUserSchema, userParamsSchema } from "../validation/users.ts";

const router = Router()

router.use(authenticateToken)

router.get('/', validateQuery(listUsersQuerySchema), listUsers)
router.get('/:id', validateParams(userParamsSchema), getUser)
router.put('/:id', validateParams(userParamsSchema), validateBody(updateUserSchema), updateUser)
router.delete('/:id', validateParams(userParamsSchema), validateBody(deleteUserSchema), deleteUser)

export default router
