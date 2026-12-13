import request from "supertest";
import app from "../server.ts";
import { eq } from 'drizzle-orm'
import db from '../db/connection.ts'
import { entries, habits, tags, users } from '../db/schema.ts'
import { cleanupDatabase, createTestEntry, createTestHabit, createTestTag, createTestUser } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const MISSING_ID = '00000000-0000-0000-0000-000000000000'

describe('User Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('GET /api/users', () => {
    it('should require authentication', async () => {
      await request(app).get('/api/users').expect(401)
    })

    it('should list users with public fields only', async () => {
      const me = await createTestUser()
      await createTestUser()

      const response = await request(app).get('/api/users').set(auth(me.token)).expect(200)

      expect(response.body.users).toHaveLength(2)
      for (const user of response.body.users) {
        expect(Object.keys(user).sort()).toEqual(['createdAt', 'id', 'username'])
      }
      expect(response.body.pagination).toEqual({ limit: 20, offset: 0, total: 2 })
    })

    it('should paginate with limit and offset', async () => {
      const me = await createTestUser({ username: 'aaa-first' })
      await createTestUser({ username: 'bbb-second' })
      await createTestUser({ username: 'ccc-third' })

      const response = await request(app)
        .get('/api/users?limit=1&offset=1')
        .set(auth(me.token))
        .expect(200)

      expect(response.body.users).toHaveLength(1)
      expect(response.body.users[0].username).toBe('bbb-second')
      expect(response.body.pagination).toEqual({ limit: 1, offset: 1, total: 3 })
    })

    it('should reject invalid pagination with 400', async () => {
      const me = await createTestUser()

      await request(app).get('/api/users?limit=0').set(auth(me.token)).expect(400)
      await request(app).get('/api/users?limit=1000').set(auth(me.token)).expect(400)
      await request(app).get('/api/users?offset=abc').set(auth(me.token)).expect(400)
    })
  })

  describe('GET /api/users/:id', () => {
    it('should return the full profile for yourself, without the password', async () => {
      const me = await createTestUser()

      const response = await request(app)
        .get(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .expect(200)

      expect(response.body.user.email).toBe(me.user.email)
      expect(response.body.user.timezone).toBe('UTC')
      expect(response.body.user).not.toHaveProperty('password')
    })

    it('should return only public fields for someone else', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      const response = await request(app)
        .get(`/api/users/${other.user.id}`)
        .set(auth(me.token))
        .expect(200)

      expect(Object.keys(response.body.user).sort()).toEqual(['createdAt', 'id', 'username'])
    })

    it('should return 404 for an unknown user and 400 for a bad id', async () => {
      const me = await createTestUser()

      await request(app).get(`/api/users/${MISSING_ID}`).set(auth(me.token)).expect(404)
      await request(app).get('/api/users/abc').set(auth(me.token)).expect(400)
    })
  })

  describe('PUT /api/users/:id', () => {
    it('should update your own profile', async () => {
      const me = await createTestUser()

      const response = await request(app)
        .put(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ firstName: 'Renamed', username: 'renamed-user' })
        .expect(200)

      expect(response.body.user).toMatchObject({ firstName: 'Renamed', username: 'renamed-user' })
      expect(response.body.user).not.toHaveProperty('password')
    })

    it('should change the timezone, and reject an unknown one', async () => {
      const me = await createTestUser()
      const update = (timezone: string) => request(app)
        .put(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ timezone })

      const changed = await update('america/los_angeles').expect(200)
      expect(changed.body.user.timezone).toBe('America/Los_Angeles')

      await update('Mars/Phobos').expect(400)

      const profile = await request(app).get(`/api/users/${me.user.id}`).set(auth(me.token)).expect(200)
      expect(profile.body.user.timezone).toBe('America/Los_Angeles')
    })

    it('should ignore a password sent in the body', async () => {
      const me = await createTestUser()

      await request(app)
        .put(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ firstName: 'Renamed', password: 'hacked-password-1' })
        .expect(200)

      await request(app)
        .post('/api/auth/login')
        .send({ email: me.user.email, password: me.rawPassword })
        .expect(200)
    })

    it('should return 403 for another user\'s profile and leave it unchanged', async () => {
      const me = await createTestUser()
      const other = await createTestUser({ firstName: 'Original' })

      await request(app)
        .put(`/api/users/${other.user.id}`)
        .set(auth(me.token))
        .send({ firstName: 'Hacked' })
        .expect(403)

      const response = await request(app)
        .get(`/api/users/${other.user.id}`)
        .set(auth(other.token))
        .expect(200)
      expect(response.body.user.firstName).toBe('Original')
    })

    it('should return 409 when the email is already taken', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      const response = await request(app)
        .put(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ email: other.user.email })
        .expect(409)

      expect(response.body.error).toBe('Email already in use')
    })

    it('should reject an empty body and an invalid email with 400', async () => {
      const me = await createTestUser()

      await request(app).put(`/api/users/${me.user.id}`).set(auth(me.token)).send({}).expect(400)
      await request(app)
        .put(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ email: 'not-an-email' })
        .expect(400)
    })
  })

  describe('DELETE /api/users/:id', () => {
    it('should delete the account and everything it owns, and nothing of anyone else', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const myHabit = await createTestHabit(me.user.id)
      await createTestEntry(myHabit.id)
      await createTestTag(me.user.id)
      const otherHabit = await createTestHabit(other.user.id)

      await request(app)
        .delete(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ currentPassword: me.rawPassword })
        .expect(204)

      expect(await db.select().from(habits).where(eq(habits.userId, me.user.id))).toHaveLength(0)
      expect(await db.select().from(entries).where(eq(entries.habitId, myHabit.id))).toHaveLength(0)
      expect(await db.select().from(tags).where(eq(tags.userId, me.user.id))).toHaveLength(0)
      expect(await db.select().from(habits).where(eq(habits.id, otherHabit.id))).toHaveLength(1)

      await request(app)
        .post('/api/auth/login')
        .send({ email: me.user.email, password: me.rawPassword })
        .expect(401)
    })

    it('should return 404 when the same token is used again after the deletion', async () => {
      const me = await createTestUser()
      const remove = () =>
        request(app).delete(`/api/users/${me.user.id}`).set(auth(me.token)).send({ currentPassword: me.rawPassword })

      await remove().expect(204)
      await remove().expect(404)
    })

    it('should return 403 for someone else\'s account and keep it', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      await request(app)
        .delete(`/api/users/${other.user.id}`)
        .set(auth(me.token))
        .send({ currentPassword: me.rawPassword })
        .expect(403)

      await request(app).get(`/api/users/${other.user.id}`).set(auth(other.token)).expect(200)
    })

    it('should return 400 for a wrong password and keep the account', async () => {
      const me = await createTestUser()

      const response = await request(app)
        .delete(`/api/users/${me.user.id}`)
        .set(auth(me.token))
        .send({ currentPassword: 'WrongPassword1!' })
        .expect(400)

      expect(response.body.error).toBe('Current password is incorrect')
      await request(app).get(`/api/users/${me.user.id}`).set(auth(me.token)).expect(200)
    })

    it('should reject a missing or empty password with 400', async () => {
      const me = await createTestUser()

      await request(app).delete(`/api/users/${me.user.id}`).set(auth(me.token)).expect(400)
      await request(app).delete(`/api/users/${me.user.id}`).set(auth(me.token)).send({ currentPassword: '' }).expect(400)
    })

    it('should require authentication', async () => {
      const me = await createTestUser()

      await request(app).delete(`/api/users/${me.user.id}`).send({ currentPassword: me.rawPassword }).expect(401)
    })
  })

  describe('matches the OpenAPI document', () => {
    it('GET /api/users: 200, 400 and 401', async () => {
      const me = await createTestUser()

      expectContract(await request(app).get('/api/users').set(auth(me.token)).expect(200))
      expectContract(await request(app).get('/api/users?limit=0').set(auth(me.token)).expect(400))
      expectContract(await request(app).get('/api/users').expect(401))
    })

    it('GET /api/users/{id}: 200 (me and someone else), 400, 401 and 404', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      expectContract(await request(app).get(`/api/users/${me.user.id}`).set(auth(me.token)).expect(200))
      expectContract(await request(app).get(`/api/users/${other.user.id}`).set(auth(me.token)).expect(200))
      expectContract(await request(app).get('/api/users/abc').set(auth(me.token)).expect(400))
      expectContract(await request(app).get(`/api/users/${me.user.id}`).expect(401))
      expectContract(await request(app).get(`/api/users/${MISSING_ID}`).set(auth(me.token)).expect(404))
    })

    it('PUT /api/users/{id}: 200, 400, 401, 403, 404 and 409', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const url = `/api/users/${me.user.id}`
      const body = { firstName: 'Anna' }

      expectContract(await request(app).put(url).set(auth(me.token)).send(body).expect(200))
      expectContract(await request(app).put(url).set(auth(me.token)).send({}).expect(400))
      expectContract(await request(app).put(url).send(body).expect(401))
      expectContract(await request(app).put(`/api/users/${other.user.id}`).set(auth(me.token)).send(body).expect(403))
      expectContract(await request(app).put(url).set(auth(me.token)).send({ username: other.user.username }).expect(409))

      await db.delete(users).where(eq(users.id, me.user.id))
      expectContract(await request(app).put(url).set(auth(me.token)).send(body).expect(404))
    })

    it('DELETE /api/users/{id}: 204, 400 (both shapes), 401, 403 and 404', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const url = `/api/users/${me.user.id}`
      const body = { currentPassword: me.rawPassword }

      expectContract(await request(app).delete(url).set(auth(me.token)).send({}).expect(400))
      expectContract(await request(app).delete(url).set(auth(me.token)).send({ currentPassword: 'wrong' }).expect(400))
      expectContract(await request(app).delete(url).send(body).expect(401))
      expectContract(await request(app).delete(`/api/users/${other.user.id}`).set(auth(me.token)).send(body).expect(403))
      expectContract(await request(app).delete(url).set(auth(me.token)).send(body).expect(204))
      expectContract(await request(app).delete(url).set(auth(me.token)).send(body).expect(404))
    })
  })
})
