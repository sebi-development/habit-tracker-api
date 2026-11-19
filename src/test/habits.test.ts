import request from "supertest";
import app from "../server.ts";
import { addTagsToHabit, cleanupDatabase, createTestHabit, createTestTag, createTestUser } from './setup/dbHelpers.ts'
import db from "../db/connection.ts";
import { tags, FREQUENCIES } from "../db/schema.ts";
import { run } from "node:test";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const MISSING_ID = '00000000-0000-0000-0000-000000000000'

describe('Habit Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('authentication', () => {
    it('should reject requests without a token', async () => {
      const response = await request(app).get('/api/habits').expect(401)
      expect(response.body.error).toBe('Missing token')
    })

    it('should reject an invalid token', async () => {
      await request(app).get('/api/habits').set(auth('garbage')).expect(403)
    })
  })

  describe('GET /api/habits', () => {
    it('should list only the current user\'s habits', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      await createTestHabit(me.user.id, { name: 'Mine' })
      await createTestHabit(other.user.id, { name: 'Not mine' })

      const response = await request(app).get('/api/habits').set(auth(me.token)).expect(200)

      expect(response.body.habits).toHaveLength(1)
      expect(response.body.habits[0].name).toBe('Mine')
      expect(response.body.habits[0].tags).toEqual([])
      expect(response.body.habits[0]).not.toHaveProperty('habitTags')
    })

    describe('filters', () => {
      // The data every test in this block starts from:
      //
      //   habit      frequency   active   tags               owner
      //   ─────      ─────────   ──────   ────────────────   ─────
      //   Read       daily       yes      (none)             me
      //   Run        weekly      yes      Health, Morning    me
      //   Meditate   weekly      no       Morning            me
      //   Swim       weekly      yes      Health             someone else  <- must never show up
      //
      let token: string
      let healthTagId: string

      beforeEach(async () => {
        const me = await createTestUser()
        const otherUser = await createTestUser()
        token = me.token

        const healthTag = await createTestTag('Health')
        const morningTag = await createTestTag('Morning')
        healthTagId = healthTag.id

        await createTestHabit(me.user.id, { name: 'Read', frequency: 'daily' })
        const runHabit = await createTestHabit(me.user.id, { name: 'Run', frequency: 'weekly' })
        const meditateHabit = await createTestHabit(me.user.id, { name: 'Meditate', frequency: 'weekly', isActive: false })
        const swimHabit = await createTestHabit(otherUser.user.id, { name: 'Swim', frequency: 'weekly' })

        await addTagsToHabit(runHabit.id, [healthTag.id, morningTag.id])
        await addTagsToHabit(meditateHabit.id, [morningTag.id])
        await addTagsToHabit(swimHabit.id, [healthTag.id])
      })

      // The names in a response, sorted, so a test doesn't depend on the default ordering.
      const namesOf = (response: request.Response) =>
        response.body.habits.map((habit: { name: string }) => habit.name).sort()

      it('should return only the habits with the given frequency', async () => {
        const response = await request(app).get('/api/habits?frequency=weekly').set(auth(token)).expect(200)

        // Swim is weekly too, but belongs to someone else, so it must not be here.
        expect(namesOf(response)).toEqual(['Meditate', 'Run'])
      })

      it('should return only active habits for isActive=true', async () => {
        const response = await request(app).get('/api/habits?isActive=true').set(auth(token)).expect(200)

        expect(namesOf(response)).toEqual(['Read', 'Run'])
      })

      it('should return only inactive habits for isActive=false (the "false" string must not become true)', async () => {
        const response = await request(app).get('/api/habits?isActive=false').set(auth(token)).expect(200)

        expect(namesOf(response)).toEqual(['Meditate'])
      })

      it('should return only the habits with the given tag, each still showing ALL its tags', async () => {
        const response = await request(app).get(`/api/habits?tagId=${healthTagId}`).set(auth(token)).expect(200)

        // Swim has Health too, but is not mine. Read has no tags. Meditate has only Morning.
        expect(namesOf(response)).toEqual(['Run'])

        // Run was found through Health, but its other tag must not be filtered away.
        const [runHabit] = response.body.habits
        expect(runHabit.tags.map((tag: { name: string }) => tag.name).sort()).toEqual(['Health', 'Morning'])
      })

      it('should combine filters: frequency=weekly + isActive=true gives only Run', async () => {
        const response = await request(app)
          .get('/api/habits?frequency=weekly&isActive=true')
          .set(auth(token))
          .expect(200)

        expect(namesOf(response)).toEqual(['Run'])
      })

      it('should return an empty list when nothing matches', async () => {
        // Nobody has a monthly habit
        const response = await request(app).get('/api/habits?frequency=monthly').set(auth(token)).expect(200)

        expect(response.body.habits).toEqual([])
      })

      it.each(['frequency=banana', 'isActive=yes', 'tagId=abc'])('should reject "%s" with 400', async (query) => {
        const response = await request(app).get(`/api/habits?${query}`).set(auth(token)).expect(400)

        expect(response.body.error).toBe('Invalid query params')
      })
    })
  })

  describe('POST /api/habits', () => {
    it('should create a habit owned by the current user', async () => {
      const { token, user } = await createTestUser()

      const response = await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: 'Read', frequency: 'daily', targetCount: 2 })
        .expect(201)

      expect(response.body.habit).toMatchObject({ name: 'Read', targetCount: 2, userId: user.id })
    })

    it('should ignore a userId sent by the client', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      const response = await request(app)
        .post('/api/habits')
        .set(auth(me.token))
        .send({ name: 'Read', frequency: 'daily', userId: other.user.id })
        .expect(201)

      expect(response.body.habit.userId).toBe(me.user.id)
    })

    it('should reject invalid data with 400', async () => {
      const { token } = await createTestUser()

      await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: '', frequency: 'daily', targetCount: 'three' })
        .expect(400)
    })

    it.each(FREQUENCIES)('should accept the frequency "%s"', async (frequency) => {
      const { token } = await createTestUser()

      const response = await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: 'Read', frequency })
        .expect(201)

      expect(response.body.habit.frequency).toBe(frequency)
    })

    // Strict on purpose: "Daily" is rejected, not quietly lowercased.
    it.each(['banana', 'Daily', ' daily', ''])('should reject the frequency "%s" with 400', async (frequency) => {
      const { token } = await createTestUser()

      await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: 'Read', frequency })
        .expect(400)
    })

    it('should reject a missing frequency with 400', async () => {
      const { token } = await createTestUser()

      await request(app).post('/api/habits').set(auth(token)).send({ name: 'Read' }).expect(400)
    })

    it('should link a tag only once when it is sent twice', async () => {
      const { token } = await createTestUser()
      const [tag] = await db.insert(tags).values({ name: 'Health' }).returning()

      // habit_tags has a unique (habit_id, tag_id) index: a duplicate link would be a 500
      await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: 'Run', frequency: 'daily', tagIds: [tag.id, tag.id] })
        .expect(201)

      const response = await request(app).get('/api/habits').set(auth(token)).expect(200)
      expect(response.body.habits[0].tags).toHaveLength(1)
    })

    it('should reject an unknown tag with 400', async () => {
      const { token } = await createTestUser()

      const response = await request(app)
        .post('/api/habits')
        .set(auth(token))
        .send({ name: 'Read', frequency: 'daily', tagIds: [MISSING_ID] })
        .expect(400)

      expect(response.body.error).toBe('One or more tags do not exist')
    })
  })

  describe('GET /api/habits/:id', () => {
    it('should return the habit with tags and recent entries', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { name: 'Run' })
      await request(app).post(`/api/habits/${habit.id}/complete`).set(auth(token)).expect(201)

      const response = await request(app).get(`/api/habits/${habit.id}`).set(auth(token)).expect(200)

      expect(response.body.habit.name).toBe('Run')
      expect(response.body.habit.tags).toEqual([])
      expect(response.body.habit.entries).toHaveLength(1)
    })

    it('should return 404 for another user\'s habit', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const habit = await createTestHabit(other.user.id)

      await request(app).get(`/api/habits/${habit.id}`).set(auth(me.token)).expect(404)
    })

    it('should return 400 for an id that is not a UUID', async () => {
      const { token } = await createTestUser()
      await request(app).get('/api/habits/abc').set(auth(token)).expect(400)
    })
  })

  describe('PATCH /api/habits/:id', () => {
    it('should update the given fields only', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { name: 'Old', frequency: 'daily' })

      const response = await request(app)
        .patch(`/api/habits/${habit.id}`)
        .set(auth(token))
        .send({ name: 'New' })
        .expect(200)

      expect(response.body.habit).toMatchObject({ name: 'New', frequency: 'daily' })
    })

    it('should change the frequency to another valid value', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { frequency: 'daily' })

      const response = await request(app)
        .patch(`/api/habits/${habit.id}`)
        .set(auth(token))
        .send({ frequency: 'weekly' })
        .expect(200)

      expect(response.body.habit.frequency).toBe('weekly')
    })

    it('should reject an invalid frequency and leave the habit unchanged', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { frequency: 'daily' })

      await request(app)
        .patch(`/api/habits/${habit.id}`)
        .set(auth(token))
        .send({ frequency: 'banana' })
        .expect(400)

      const response = await request(app).get(`/api/habits/${habit.id}`).set(auth(token)).expect(200)
      expect(response.body.habit.frequency).toBe('daily')
    })

    it('should reject an empty body', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      await request(app).patch(`/api/habits/${habit.id}`).set(auth(token)).send({}).expect(400)
    })

    it('should return 404 for another user\'s habit and leave it unchanged', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const habit = await createTestHabit(other.user.id, { name: 'Untouched' })

      await request(app)
        .patch(`/api/habits/${habit.id}`)
        .set(auth(me.token))
        .send({ name: 'Hacked' })
        .expect(404)

      const response = await request(app).get(`/api/habits/${habit.id}`).set(auth(other.token)).expect(200)
      expect(response.body.habit.name).toBe('Untouched')
    })
  })

  describe('DELETE /api/habits/:id', () => {
    it('should delete the habit', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      await request(app).delete(`/api/habits/${habit.id}`).set(auth(token)).expect(204)
      await request(app).get(`/api/habits/${habit.id}`).set(auth(token)).expect(404)
    })

    it('should return 404 for another user\'s habit and not delete it', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const habit = await createTestHabit(other.user.id)

      await request(app).delete(`/api/habits/${habit.id}`).set(auth(me.token)).expect(404)
      await request(app).get(`/api/habits/${habit.id}`).set(auth(other.token)).expect(200)
    })
  })

  describe('POST /api/habits/:id/complete', () => {
    it('should record a completion with no body', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      const response = await request(app)
        .post(`/api/habits/${habit.id}/complete`)
        .set(auth(token))
        .expect(201)

      expect(response.body.entry.habitId).toBe(habit.id)
      expect(response.body.entry.completionDate).toBeDefined()
    })

    it('should accept a note and an earlier completion date', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      const response = await request(app)
        .post(`/api/habits/${habit.id}/complete`)
        .set(auth(token))
        .send({ note: 'Felt great', completionDate: '2026-01-15T12:00:00.000Z' })
        .expect(201)

      expect(response.body.entry.note).toBe('Felt great')
      expect(response.body.entry.completionDate).toBe('2026-01-15T12:00:00.000Z')
    })

    it('should reject a completion date in the future', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      await request(app)
        .post(`/api/habits/${habit.id}/complete`)
        .set(auth(token))
        .send({ completionDate: '2999-01-01T00:00:00.000Z' })
        .expect(400)
    })

    it('should return 404 for another user\'s habit', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const habit = await createTestHabit(other.user.id)

      await request(app).post(`/api/habits/${habit.id}/complete`).set(auth(me.token)).expect(404)
    })
  })
})
