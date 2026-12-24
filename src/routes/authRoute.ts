import { Router } from "express";
import { changeEmail, changePassword, login, logout, register } from "../controllers/authController.ts";
import { authenticateToken } from "../middleware/auth.ts";
import { validateBody, validateParams } from "../middleware/validation.ts";
import { changeEmailSchema, changePasswordSchema, insertUserSchema, loginSchema } from "../validation/auth.ts";
import { deleteSession, listSessions, logoutOtherDevices } from "../controllers/sessionController.ts";
import { sessionParamsSchema } from "../validation/sessions.ts";

const router = Router()

router.post('/register', validateBody(insertUserSchema), register)
router.post('/login', validateBody(loginSchema), login)
router.post('/logout', authenticateToken, logout)
router.put('/email', authenticateToken, validateBody(changeEmailSchema), changeEmail)
router.put('/password', authenticateToken, validateBody(changePasswordSchema), changePassword)

router.get('/sessions', authenticateToken, listSessions)
router.delete('/sessions/:id', authenticateToken, validateParams(sessionParamsSchema), deleteSession)
router.delete('/sessions', authenticateToken, logoutOtherDevices)

export default router
