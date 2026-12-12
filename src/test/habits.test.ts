import request from "supertest";
import app from "../server.ts";
import { addTagsToHabit, cleanupDatabase, createTestEntry, createTestHabit, createTestTag, createTestUser } from './setup/dbHelpers.ts'
import { FREQUENCIES } from "../db/schema.ts";
import { expectContract } from './setup/contract.ts'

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
      const response = await request(app).get('/api/habits').set(auth('garbage')).expect(401)
      expect(response.body.error).toBe('Invalid or expired token')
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
      //   Swim       weekly      yes      Health (their own) someone else  <- must never show up
      //
      let token: string
      let healthTagId: string

      beforeEach(async () => {
        const me = await createTestUser()
        const otherUser = await createTestUser()
        token = me.token

        const healthTag = await createTestTag(me.user.id, 'Health')
        const morningTag = await createTestTag(me.user.id, 'Morning')
        const othersHealthTag = await createTestTag(otherUser.user.id, 'Health')
        healthTagId = healthTag.id

        await createTestHabit(me.user.id, { name: 'Read', frequency: 'daily' })
        const runHabit = await createTestHabit(me.user.id, { name: 'Run', frequency: 'weekly' })
        const meditateHabit = await createTestHabit(me.user.id, { name: 'Meditate', frequency: 'weekly', isActive: false })
        const swimHabit = await createTestHabit(otherUser.user.id, { name: 'Swim', frequency: 'weekly' })

        await addTagsToHabit(runHabit.id, [healthTag.id, morningTag.id])
        await addTagsToHabit(meditateHabit.id, [morningTag.id])
        await addTagsToHabit(swimHabit.id, [othersHealthTag.id])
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

    describe('sorting', () => {
      // Three habits of mine, created in this order (so "oldest" and "newest" are known):
      //
      //   created 1st    created 2nd    created 3rd
      //   Read           Run            Meditate
      //
      let token: string

      beforeEach(async () => {
        const me = await createTestUser()
        token = me.token

        await createTestHabit(me.user.id, { name: 'Read' })
        await createTestHabit(me.user.id, { name: 'Run' })
        await createTestHabit(me.user.id, { name: 'Meditate' })
      })

      // The names in the order the API sent them. No .sort() here: for these tests the order IS the result.
      const namesInOrder = (response: request.Response): string[] =>
        response.body.habits.map((habit: { name: string }) => habit.name)

      it('should list the newest habit first when no sorting is asked for', async () => {
        const response = await request(app).get('/api/habits').set(auth(token)).expect(200)

        expect(namesInOrder(response)).toEqual(['Meditate', 'Run', 'Read'])
      })

      it('should sort by createdAt ascending (oldest first)', async () => {
        const response = await request(app).get('/api/habits?sort=createdAt&order=asc').set(auth(token)).expect(200)

        expect(namesInOrder(response)).toEqual(['Read', 'Run', 'Meditate'])
      })

      it('should sort by name from A to Z', async () => {
        const response = await request(app).get('/api/habits?sort=name&order=asc').set(auth(token)).expect(200)

        expect(namesInOrder(response)).toEqual(['Meditate', 'Read', 'Run'])
      })

      it('should sort by name from Z to A', async () => {
        const response = await request(app).get('/api/habits?sort=name&order=desc').set(auth(token)).expect(200)

        expect(namesInOrder(response)).toEqual(['Run', 'Read', 'Meditate'])
      })

      it.each(['sort=password', 'order=sideways'])('should reject "%s" with 400', async (query) => {
        const response = await request(app).get(`/api/habits?${query}`).set(auth(token)).expect(400)

        expect(response.body.error).toBe('Invalid query params')
      })
    })

    describe('pagination', () => {
      // The cursor is the id of the last habit on the previous page.
      let token: string
      let otherUsersHabitId: string

      beforeEach(async () => {
        const me = await createTestUser()
        const otherUser = await createTestUser()
        token = me.token

        const otherUsersHabit = await createTestHabit(otherUser.user.id, { name: 'Swim' })
        otherUsersHabitId = otherUsersHabit.id
      })

      it('should answer 400 "Invalid cursor" for a habit id that does not exist', async () => {
        const response = await request(app).get(`/api/habits?cursor=${MISSING_ID}`).set(auth(token)).expect(400)

        expect(response.body).toEqual({ error: 'Invalid cursor' })
      })

      it('should answer a cursor that is someone else\'s habit exactly like one that does not exist', async () => {
        const unknown = await request(app).get(`/api/habits?cursor=${MISSING_ID}`).set(auth(token)).expect(400)
        const foreign = await request(app).get(`/api/habits?cursor=${otherUsersHabitId}`).set(auth(token)).expect(400)

        // Same status AND same body: nothing here tells a client which ids exist.
        expect(foreign.body).toEqual(unknown.body)
      })

      it('should reject a cursor that is not a UUID with 400', async () => {
        await request(app).get('/api/habits?cursor=abc').set(auth(token)).expect(400)
      })
    })

    describe('paging through the whole list', () => {
      // Seven habits of mine, with deliberate name ties (three "Run", two "Read"),
      // plus one habit of someone else's that must never show up:
      //
      //   created:   1:Run  2:Read  3:Run  4:Meditate  5:Swim  6:Run  7:Yoga      (mine)
      //                                                         "Hidden"          (someone else's)
      //
      const habitNames = ['Run', 'Read', 'Run', 'Meditate', 'Swim', 'Run', 'Yoga']
      let token: string
      let createdIds: string[] // in the order the habits were created

      beforeEach(async () => {
        const me = await createTestUser()
        const otherUser = await createTestUser()
        token = me.token
        createdIds = []

        for (const name of habitNames) {
          const habit = await createTestHabit(me.user.id, { name })
          createdIds.push(habit.id)
        }
        await createTestHabit(otherUser.user.id, { name: 'Hidden' })
      })

      // Follows nextCursor page by page until hasMore is false. Returns the habits of every page.
      // The loop is capped, so a bug that never ends the paging fails the test instead of hanging it.
      const fetchAllPages = async (query: string, limit: number) => {
        const pages: { id: string; name: string }[][] = []
        let cursor: string | null = null

        for (let attempt = 0; attempt < 20; attempt++) {
          const cursorPart: string = cursor ? `&cursor=${cursor}` : ''
          const response: request.Response = await request(app)
            .get(`/api/habits?${query}&limit=${limit}${cursorPart}`)
            .set(auth(token))
            .expect(200)

          pages.push(response.body.habits)
          if (!response.body.pagination.hasMore) break
          cursor = response.body.pagination.nextCursor
        }
        return pages
      }

      it.each([
        { sort: 'createdAt', order: 'asc' },
        { sort: 'createdAt', order: 'desc' },
        { sort: 'name', order: 'asc' },
        { sort: 'name', order: 'desc' },
      ])('should visit every habit exactly once, in order, when sorted by $sort $order', async ({ sort, order }) => {
        const pages = await fetchAllPages(`sort=${sort}&order=${order}`, 3)

        // 7 habits, 3 per page: 3 + 3 + 1
        expect(pages.map((page) => page.length)).toEqual([3, 3, 1])

        const ids = pages.flat().map((habit) => habit.id)
        const names = pages.flat().map((habit) => habit.name)

        // No duplicates and no gaps: exactly my seven habits, each once.
        expect(new Set(ids).size).toBe(7)
        expect([...ids].sort()).toEqual([...createdIds].sort())

        // And in the right order (known from how the data was created).
        if (sort === 'createdAt') {
          expect(ids).toEqual(order === 'asc' ? createdIds : [...createdIds].reverse())
        } else {
          const alphabetical = [...habitNames].sort()
          expect(names).toEqual(order === 'asc' ? alphabetical : alphabetical.reverse())
        }
      })

      it('should report hasMore and the id of the last habit on the page as nextCursor', async () => {
        // Default order is newest first, so page 1 holds habits 7, 6 and 5.
        const response = await request(app).get('/api/habits?limit=3').set(auth(token)).expect(200)

        expect(response.body.habits).toHaveLength(3)
        expect(response.body.pagination).toEqual({
          limit: 3,
          hasMore: true,
          nextCursor: createdIds[4], // habit 5, the last one sent (not the extra one fetched)
        })
      })

      it.each([7, 100])('should report no more pages and no cursor when limit=%i covers the whole list', async (limit) => {
        const response = await request(app).get(`/api/habits?limit=${limit}`).set(auth(token)).expect(200)

        expect(response.body.habits).toHaveLength(7)
        expect(response.body.pagination).toEqual({ limit, hasMore: false, nextCursor: null })
      })

      it.each(['limit=0', 'limit=101', 'limit=abc'])('should reject "%s" with 400', async (query) => {
        await request(app).get(`/api/habits?${query}`).set(auth(token)).expect(400)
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
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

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

    it('should answer a tag that belongs to someone else exactly like one that does not exist', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const othersTag = await createTestTag(other.user.id, 'Secret')
      const body = { name: 'Read', frequency: 'daily' }

      const unknown = await request(app)
        .post('/api/habits').set(auth(me.token)).send({ ...body, tagIds: [MISSING_ID] }).expect(400)
      const foreign = await request(app)
        .post('/api/habits').set(auth(me.token)).send({ ...body, tagIds: [othersTag.id] }).expect(400)

      // Same status AND same body: a client can't tell "not yours" from "doesn't exist".
      expect(foreign.body).toEqual(unknown.body)

      // And nothing was half-saved: no habit was created.
      const list = await request(app).get('/api/habits').set(auth(me.token)).expect(200)
      expect(list.body.habits).toEqual([])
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

    it('should reject a tag that belongs to someone else and keep the tags the habit has', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const myTag = await createTestTag(me.user.id, 'Health')
      const othersTag = await createTestTag(other.user.id, 'Secret')
      const habit = await createTestHabit(me.user.id)
      await addTagsToHabit(habit.id, [myTag.id])

      await request(app)
        .patch(`/api/habits/${habit.id}`)
        .set(auth(me.token))
        .send({ tagIds: [othersTag.id] })
        .expect(400)

      const response = await request(app).get(`/api/habits/${habit.id}`).set(auth(me.token)).expect(200)
      expect(response.body.habit.tags.map((tag: { name: string }) => tag.name)).toEqual(['Health'])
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

    const complete = (token: string, habitId: string, completionDate?: string) =>
      request(app).post(`/api/habits/${habitId}/complete`).set(auth(token)).send({ completionDate })

    it('should return 409 once the target for the period is reached, and allow the next day', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { targetCount: 2 })

      await complete(token, habit.id, '2026-01-15T08:00:00Z').expect(201)
      await complete(token, habit.id, '2026-01-15T12:00:00Z').expect(201)
      const response = await complete(token, habit.id, '2026-01-15T18:00:00Z').expect(409)
      await complete(token, habit.id, '2026-01-16T08:00:00Z').expect(201)

      expect(response.body.error).toBe('The target for this period is already reached')
    })

    it('should count the day in the user\'s timezone', async () => {
      const { token, user } = await createTestUser({ timezone: 'Europe/Bratislava' })
      const habit = await createTestHabit(user.id)

      // 23:30 UTC on the 15th is already the 16th in Bratislava
      await complete(token, habit.id, '2026-01-15T12:00:00Z').expect(201)
      await complete(token, habit.id, '2026-01-15T23:30:00Z').expect(201)
      await complete(token, habit.id, '2026-01-16T12:00:00Z').expect(409)
    })

    it('should count a whole week for a weekly habit', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id, { frequency: 'weekly' })

      await complete(token, habit.id, '2026-01-12T12:00:00Z').expect(201)
      await complete(token, habit.id, '2026-01-18T12:00:00Z').expect(409)
      await complete(token, habit.id, '2026-01-19T12:00:00Z').expect(201)
    })

    it('should save only one of several completions sent at the same time', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      const five = Array.from({ length: 5 })
      // Open the pool's connections first, otherwise the requests arrive one after another and never overlap
      await Promise.all(five.map(() => request(app).get('/api/habits').set(auth(token))))

      const responses = await Promise.all(five.map(() => complete(token, habit.id)))

      expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409, 409])
    })
  })

  describe('matches the OpenAPI document', () => {
    it('GET /api/habits: 200, 400 (both shapes) and 401', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id)
      const habit = await createTestHabit(user.id)
      await createTestHabit(user.id)
      await addTagsToHabit(habit.id, [tag.id])

      expectContract(await request(app).get('/api/habits').set(auth(token)).expect(200))
      expectContract(await request(app).get('/api/habits?limit=1').set(auth(token)).expect(200))
      expectContract(await request(app).get('/api/habits?limit=0').set(auth(token)).expect(400))
      expectContract(await request(app).get(`/api/habits?cursor=${MISSING_ID}`).set(auth(token)).expect(400))
      expectContract(await request(app).get('/api/habits').expect(401))
    })

    it('POST /api/habits: 201, 400 (both shapes) and 401', async () => {
      const { token } = await createTestUser()
      const body = { name: 'Run', frequency: 'daily' }

      expectContract(await request(app).post('/api/habits').set(auth(token)).send(body).expect(201))
      expectContract(await request(app).post('/api/habits').set(auth(token)).send({}).expect(400))
      expectContract(await request(app).post('/api/habits').set(auth(token)).send({ ...body, tagIds: [MISSING_ID] }).expect(400))
      expectContract(await request(app).post('/api/habits').send(body).expect(401))
    })

    it('GET /api/habits/{id}: 200, 400, 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id)
      const habit = await createTestHabit(user.id)
      await addTagsToHabit(habit.id, [tag.id])
      await createTestEntry(habit.id)

      expectContract(await request(app).get(`/api/habits/${habit.id}`).set(auth(token)).expect(200))
      expectContract(await request(app).get('/api/habits/abc').set(auth(token)).expect(400))
      expectContract(await request(app).get(`/api/habits/${habit.id}`).expect(401))
      expectContract(await request(app).get(`/api/habits/${MISSING_ID}`).set(auth(token)).expect(404))
    })

    it('PATCH /api/habits/{id}: 200, 400, 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      const body = { name: 'Walk' }

      expectContract(await request(app).patch(`/api/habits/${habit.id}`).set(auth(token)).send(body).expect(200))
      expectContract(await request(app).patch(`/api/habits/${habit.id}`).set(auth(token)).send({}).expect(400))
      expectContract(await request(app).patch(`/api/habits/${habit.id}`).send(body).expect(401))
      expectContract(await request(app).patch(`/api/habits/${MISSING_ID}`).set(auth(token)).send(body).expect(404))
    })

    it('DELETE /api/habits/{id}: 204, 400, 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)

      expectContract(await request(app).delete(`/api/habits/${habit.id}`).expect(401))
      expectContract(await request(app).delete(`/api/habits/${habit.id}`).set(auth(token)).expect(204))
      expectContract(await request(app).delete('/api/habits/abc').set(auth(token)).expect(400))
      expectContract(await request(app).delete(`/api/habits/${MISSING_ID}`).set(auth(token)).expect(404))
    })

    it('POST /api/habits/{id}/complete: 201, 400, 401, 404 and 409', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      const url = `/api/habits/${habit.id}/complete`

      expectContract(await request(app).post(url).set(auth(token)).expect(201))
      expectContract(await request(app).post(url).set(auth(token)).expect(409))
      expectContract(await request(app).post(url).set(auth(token)).send({ note: '' }).expect(400))
      expectContract(await request(app).post(url).expect(401))
      expectContract(await request(app).post(`/api/habits/${MISSING_ID}/complete`).set(auth(token)).expect(404))
    })
  })
})
