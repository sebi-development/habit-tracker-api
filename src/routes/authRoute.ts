import { Router } from "express";
import { changePassword, login, logout, register } from "../controllers/authController.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { validateBody } from "../middleware/validation.ts";
import { changePasswordSchema, insertUserSchema, loginSchema } from "../validation/auth.ts";
import { listSessions } from "../controllers/sessionController.ts";

const router = Router()

router.post('/register', validateBody(insertUserSchema), register)
router.post('/login', validateBody(loginSchema), login)
router.post('/logout', authenticateToken, logout)
router.put('/password', authenticateToken, validateBody(changePasswordSchema), changePassword)

router.get('/sessions', authenticateToken, listSessions)

export default router