import { Router } from "express";
import { changePassword, login, register } from "../controllers/authController.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { validateBody } from "../middleware/validation.ts";
import { changePasswordSchema, insertUserSchema, loginSchema } from "../validation/auth.ts";

const router = Router()

router.post('/register', validateBody(insertUserSchema), register)
router.post('/login', validateBody(loginSchema), login)
router.put('/password', authenticateToken, validateBody(changePasswordSchema), changePassword)

export default router