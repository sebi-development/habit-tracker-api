import { Router } from "express";
import { validateBody, validateParams, validateQuery } from "../middleware/validation.ts";
import { authenticateToken } from "../middleware/auth.ts";
import {
  completeHabit,
  createHabit,
  deleteHabit,
  getHabit,
  getUserHabits,
  updateHabit
} from "../controllers/habitController.ts";
import { deleteEntry, listEntries, updateEntry } from "../controllers/entryController.ts";
import { getHabitStats } from "../controllers/statsController.ts";
import {
  completeHabitSchema,
  createHabitSchema,
  habitParamsSchema,
  listHabitsQuerySchema,
  updateHabitSchema
} from "../validation/habits.ts";
import { entryParamsSchema, listEntriesQuerySchema, updateEntrySchema } from "../validation/entries.ts";

const router = Router()

router.use(authenticateToken)

router.get('/',validateQuery(listHabitsQuerySchema), getUserHabits)
router.post('/', validateBody(createHabitSchema), createHabit)

router.get('/:id', validateParams(habitParamsSchema), getHabit)
router.patch('/:id', validateParams(habitParamsSchema), validateBody(updateHabitSchema), updateHabit)
router.delete('/:id', validateParams(habitParamsSchema), deleteHabit)

router.get('/:id/stats', validateParams(habitParamsSchema), getHabitStats)

router.get('/:id/entries', validateParams(habitParamsSchema), validateQuery(listEntriesQuerySchema), listEntries)
router.post('/:id/complete', validateParams(habitParamsSchema), validateBody(completeHabitSchema), completeHabit)
router.patch('/:id/entries/:entryId', validateParams(entryParamsSchema), validateBody(updateEntrySchema), updateEntry)
router.delete('/:id/entries/:entryId', validateParams(entryParamsSchema), deleteEntry)

export default router
