import request from 'supertest'
import { eq } from 'drizzle-orm'
import app from '../server.ts'
import db from '../db/connection.ts'
import { sessions } from '../db/schema.ts'
import { createSession } from '../services/sessions.ts'
import { generateToken, type JwtPayload } from '../utils/jwt.ts'
import { cleanupDatabase, createTestUser, testDevice } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

const profile = (userId: string, token: string) =>
  request(app).get(`/api/users/${userId}`).set(auth(token))

const tokenFor = ({ id, email, username }: { id: string; email: string; username: string }, sid: string) =>
  generateToken({ id, email, username, sid })

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

describe('Session Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('revoking tokens', () => {
    it('should reject only the token whose session was deleted', async () => {
      const { user, token: laptop } = await createTestUser()
      const phoneSid = await createSession(db, user.id, testDevice)
      const phone = await tokenFor(user, phoneSid)
      await profile(user.id, phone).expect(200)

      await db.delete(sessions).where(eq(sessions.id, phoneSid))

      await profile(user.id, phone).expect(401)
      await profile(user.id, laptop).expect(200)
    })

    it('should log out my other devices, and nobody else, when I change my password', async () => {
      const { user, token: laptop, rawPassword } = await createTestUser()
      const phone = await tokenFor(user, await createSession(db, user.id, testDevice))
      const other = await createTestUser()

      await request(app)
        .put('/api/auth/password')
        .set({ Authorization: `Bearer ${laptop}` })
        .send({ currentPassword: rawPassword, newPassword: 'BrandNew1!' })
        .expect(204)

      await profile(user.id, phone).expect(401)
      await profile(user.id, laptop).expect(200)
      await profile(other.user.id, other.token).expect(200)
    })

    it('should log out this device only', async () => {
      const { user, token: laptop } = await createTestUser()
      const phone = await tokenFor(user, await createSession(db, user.id, testDevice))

      await request(app).post('/api/auth/logout').set({ Authorization: `Bearer ${phone}` }).expect(204)

      await profile(user.id, phone).expect(401)
      await profile(user.id, laptop).expect(200)
    })

    it('should reject a token whose session has expired', async () => {
      const { user, token } = await createTestUser()
      await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, user.id))

      await profile(user.id, token).expect(401)
    })

    it('should reject a token issued before sessions existed', async () => {
      const { user } = await createTestUser()
      const token = await generateToken({ id: user.id, email: user.email, username: user.username } as JwtPayload)

      await profile(user.id, token).expect(401)
    })
  })

  describe('device info', () => {
    const sessionsOf = (userId: string) =>
      db.select({ userAgent: sessions.userAgent, ip: sessions.ip }).from(sessions).where(eq(sessions.userId, userId))

    it('should save the browser and IP of a login', async () => {
      const { user, rawPassword } = await createTestUser()
      await db.delete(sessions).where(eq(sessions.userId, user.id))

      await request(app)
        .post('/api/auth/login')
        .set('User-Agent', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1')
        .send({ email: user.email, password: rawPassword })
        .expect(200)

      expect(await sessionsOf(user.id)).toEqual([
        { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1', ip: '127.0.0.1' },
      ])
    })

    it("should save 'unknown' without a User-Agent and cut a very long one", async () => {
      const body = { password: 'Test1234!', timezone: 'UTC' }
      const quiet = await request(app).post('/api/auth/register').unset('User-Agent')
        .send({ ...body, email: 'quiet@example.com', username: 'quiet' }).expect(201)
      const long = await request(app).post('/api/auth/register').set('User-Agent', 'x'.repeat(5000))
        .send({ ...body, email: 'long@example.com', username: 'long' }).expect(201)

      expect((await sessionsOf(quiet.body.user.id))[0].userAgent).toBe('unknown')
      expect((await sessionsOf(long.body.user.id))[0].userAgent).toHaveLength(512)
    })
  })

  describe('GET /api/auth/sessions', () => {
    it('should require authentication', async () => {
      await request(app).get('/api/auth/sessions').expect(401)
    })

    it('should list only my active sessions, newest first, and mark this device', async () => {
      const { user, token: laptop } = await createTestUser()
      const phoneSid = await createSession(db, user.id, { userAgent: IPHONE, ip: '203.0.113.7' })
      const expiredSid = await createSession(db, user.id, testDevice)
      await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, expiredSid))
      await createTestUser()

      const response = await request(app).get('/api/auth/sessions').set(auth(laptop)).expect(200)

      const list = response.body.sessions
      expect(list).toHaveLength(2)
      expect(list[0].id).toBe(phoneSid)
      expect(list.map((session: { current: boolean }) => session.current)).toEqual([false, true])
    })

    it('should send device names instead of the raw User-Agent', async () => {
      const { user } = await createTestUser()
      const phoneSid = await createSession(db, user.id, { userAgent: IPHONE, ip: '203.0.113.7' })
      const phone = await tokenFor(user, phoneSid)

      const response = await request(app).get('/api/auth/sessions').set(auth(phone)).expect(200)

      const mine = response.body.sessions.find((session: { id: string }) => session.id === phoneSid)
      expect(mine).toMatchObject({ os: 'iOS', browser: 'Safari', type: 'mobile', ip: '203.0.113.7', current: true })
      expect(mine).not.toHaveProperty('userAgent')
      expect(mine).not.toHaveProperty('userId')
    })
  })

  describe('last used', () => {
    it('should refresh the time only when it is more than 10 minutes old', async () => {
      const { user, token } = await createTestUser()
      const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000)
      const lastUsedAfterRequest = async (lastUsedAt: Date) => {
        await db.update(sessions).set({ lastUsedAt }).where(eq(sessions.userId, user.id))
        const response = await request(app).get('/api/auth/sessions').set(auth(token)).expect(200)
        return new Date(response.body.sessions[0].lastUsedAt)
      }
      const recent = minutesAgo(9)

      expect(await lastUsedAfterRequest(recent)).toEqual(recent)
      expect((await lastUsedAfterRequest(minutesAgo(11))).getTime()).toBeGreaterThan(minutesAgo(1).getTime())
    })

    it('should still answer when the time cannot be saved', async () => {
      const { user, token } = await createTestUser()
      await db.update(sessions).set({ lastUsedAt: new Date(0) }).where(eq(sessions.userId, user.id))
      vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(db, 'update').mockImplementation(() => { throw new Error('database is down') })

      await profile(user.id, token).expect(200)
    })
  })

  describe('DELETE /api/auth/sessions/:id', () => {
    it("should log out my other device, but never someone else's", async () => {
      const { user, token: laptop } = await createTestUser()
      const phoneSid = await createSession(db, user.id, testDevice)
      const phone = await tokenFor(user, phoneSid)
      const other = await createTestUser()
      const otherSid = await createSession(db, other.user.id, testDevice)
      const logOut = (id: string) => request(app).delete(`/api/auth/sessions/${id}`).set(auth(laptop))

      expectContract(await logOut(phoneSid).expect(204))
      expectContract(await logOut(otherSid).expect(404))
      expectContract(await logOut('not-a-uuid').expect(400))

      await profile(user.id, phone).expect(401)
      await profile(user.id, laptop).expect(200)
      await profile(other.user.id, await tokenFor(other.user, otherSid)).expect(200)
    })
  })

  describe('DELETE /api/auth/sessions', () => {
    const logOutOthers = (token: string) => request(app).delete('/api/auth/sessions').set(auth(token))

    it('should log out my other devices and keep the one that asked', async () => {
      const { user, token: laptop } = await createTestUser()
      const phone = await tokenFor(user, await createSession(db, user.id, testDevice))
      const tablet = await tokenFor(user, await createSession(db, user.id, testDevice))

      const response = await logOutOthers(phone).expect(204)

      expect(response.text).toBe('')
      await profile(user.id, laptop).expect(401)
      await profile(user.id, tablet).expect(401)
      await profile(user.id, phone).expect(200)
    })

    it("should leave another user's session working", async () => {
      const { token } = await createTestUser()
      const other = await createTestUser()

      await logOutOthers(token).expect(204)

      await profile(other.user.id, other.token).expect(200)
    })

    it('should answer 204 and keep me logged in when there is no other device', async () => {
      const { user, token } = await createTestUser()

      await logOutOthers(token).expect(204)

      await profile(user.id, token).expect(200)
    })

    it('should answer 401 without a token and keep every session', async () => {
      const { user, token: laptop } = await createTestUser()
      const phone = await tokenFor(user, await createSession(db, user.id, testDevice))

      await request(app).delete('/api/auth/sessions').expect(401)

      await profile(user.id, laptop).expect(200)
      await profile(user.id, phone).expect(200)
    })

    it('should not let a logged out device log out the one that removed it', async () => {
      const { user, token: laptop } = await createTestUser()
      const phone = await tokenFor(user, await createSession(db, user.id, testDevice))
      await logOutOthers(laptop).expect(204)

      await logOutOthers(phone).expect(401)

      await profile(user.id, laptop).expect(200)
    })
  })

  describe('matches the OpenAPI document', () => {
    it('GET /api/auth/sessions: 200 and 401', async () => {
      const { user, token } = await createTestUser()
      await createSession(db, user.id, { userAgent: IPHONE, ip: '203.0.113.7' })

      expectContract(await request(app).get('/api/auth/sessions').set(auth(token)).expect(200))
      expectContract(await request(app).get('/api/auth/sessions').expect(401))
    })
  })
})
