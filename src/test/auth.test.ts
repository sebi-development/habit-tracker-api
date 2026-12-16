import request from "supertest";
import app from "../server.ts";
import { cleanupDatabase, createTestUser, testDevice } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'
import db from '../db/connection.ts'
import { sessions, users } from '../db/schema.ts'
import { createSession } from '../services/sessions.ts'
import { generateToken, type JwtPayload } from '../utils/jwt.ts'
import { eq } from 'drizzle-orm'

describe('Authentication Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('POST /api/auth/register', () => {
    it('should register a new user with valid data', async () => {
      const userData = {
        email: 'testemail@test.com',
        username: 'testuser',
        password: 'Test1234!',
        timezone: 'europe/bratislava'
      }
      const response = await request(app).post('/api/auth/register').send(userData).expect(201)

      expect(response.body).toHaveProperty('user')
      expect(response.body).toHaveProperty('token')
      expect(response.body.user).not.toHaveProperty('password')
      // saved (it comes back from the database) in its canonical spelling
      expect(response.body.user.timezone).toBe('Europe/Bratislava')
    })

    it('should require a timezone', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: 'testemail@test.com', username: 'testuser', password: 'Test1234!' })
        .expect(400)

      expect(response.body.details).toMatchObject([{ field: 'timezone' }])
    })

    it('should reject a duplicate email with 409', async () => {
      const { user } = await createTestUser()

      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: user.email, username: 'someone-else', password: 'Test1234!', timezone: 'UTC' })
        .expect(409)

      expect(response.body.error).toBe('Email already in use')
    })

    it('should reject invalid data with 400', async () => {
      const response = await request(app)
        .post('/api/auth/register')
        .send({ email: 'not-an-email', username: 'a', password: 'short', timezone: 'Mars/Phobos' })
        .expect(400)

      // A field can fail several rules (a weak password breaks three), so compare the fields, not the count.
      const fields = new Set(response.body.details.map((detail: { field: string }) => detail.field))
      expect(fields).toEqual(new Set(['email', 'username', 'password', 'timezone']))
    })
  })

  describe('POST /api/auth/login', () => {
    it('should log in with valid credentials', async () => {
      const testUser = await createTestUser()
      const credentials = {
        email: testUser.user.email,
        password: testUser.rawPassword
      }

      const response = await request(app).post('/api/auth/login').send(credentials).expect(200)

      expect(response.body).toHaveProperty('message')
      expect(response.body).toHaveProperty('token')
      expect(response.body).toHaveProperty('user')
      // the password hash must never be sent back
      expect(response.body.user).not.toHaveProperty('password')
    })

    it('should log in with a username instead of an email', async () => {
      const testUser = await createTestUser()

      await request(app)
        .post('/api/auth/login')
        .send({ username: testUser.user.username, password: testUser.rawPassword })
        .expect(200)
    })

    it('should reject a wrong password and an unknown user with the same 401', async () => {
      const testUser = await createTestUser()

      const wrongPassword = await request(app)
        .post('/api/auth/login')
        .send({ email: testUser.user.email, password: 'wrong-password' })
        .expect(401)

      const unknownUser = await request(app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'wrong-password' })
        .expect(401)

      // identical responses = the API doesn't reveal which emails exist
      expect(wrongPassword.body).toEqual(unknownUser.body)
    })

    it('should ignore capital letters in the email', async () => {
      const body = { email: 'Anna@Example.com', username: 'anna', password: 'Test1234!', timezone: 'UTC' }

      const response = await request(app).post('/api/auth/register').send(body).expect(201)

      expect(response.body.user.email).toBe('anna@example.com')
      await request(app).post('/api/auth/login').send({ email: 'ANNA@example.com', password: body.password }).expect(200)
      await request(app).post('/api/auth/register').send({ ...body, email: 'anna@example.com', username: 'anna2' }).expect(409)
    })
  })

  describe('PUT /api/auth/password', () => {
    const newPassword = 'BrandNew1!'

    const change = (token: string, body: object) =>
      request(app).put('/api/auth/password').set({ Authorization: `Bearer ${token}` }).send(body)

    const loginStatus = async (email: string, password: string) =>
      (await request(app).post('/api/auth/login').send({ email, password })).status

    it('should change my password and nobody else\'s', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      await change(me.token, { currentPassword: me.rawPassword, newPassword }).expect(204)

      expect(await loginStatus(me.user.email, me.rawPassword)).toBe(401)
      expect(await loginStatus(me.user.email, newPassword)).toBe(200)
      expect(await loginStatus(other.user.email, other.rawPassword)).toBe(200)
    })

    it('should reject a wrong current password with 400 and change nothing', async () => {
      const me = await createTestUser()

      const response = await change(me.token, { currentPassword: 'wrong-password', newPassword }).expect(400)

      expect(response.body.error).toBe('Current password is incorrect')
      expect(await loginStatus(me.user.email, me.rawPassword)).toBe(200)
    })

    it.each([
      ['the same as the current one', 'Current1!', 'Current1!'],
      ['too weak', 'Current1!', 'weak'],
    ])('should reject a new password that is %s', async (_case, currentPassword, next) => {
      const me = await createTestUser({ password: currentPassword })

      const response = await change(me.token, { currentPassword, newPassword: next }).expect(400)

      expect(response.body.details[0].field).toBe('newPassword')
    })

    it('should require a token', async () => {
      await request(app).put('/api/auth/password').send({ currentPassword: 'x', newPassword }).expect(401)
    })

    it('should return 401 when the account no longer exists', async () => {
      const me = await createTestUser()
      await db.delete(users).where(eq(users.id, me.user.id))

      await change(me.token, { currentPassword: me.rawPassword, newPassword }).expect(401)
    })
  })

  describe('sessions', () => {
    const profile = (userId: string, token: string) =>
      request(app).get(`/api/users/${userId}`).set({ Authorization: `Bearer ${token}` })

    const tokenFor = ({ id, email, username }: { id: string; email: string; username: string }, sid: string) =>
      generateToken({ id, email, username, sid })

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

  describe('matches the OpenAPI document', () => {
    it('POST /api/auth/register: 201, 400 (both shapes) and 409', async () => {
      const body = { email: 'anna@example.com', username: 'anna', password: 'Test1234!', timezone: 'UTC' }

      expectContract(await request(app).post('/api/auth/register').send(body).expect(201))
      expectContract(await request(app).post('/api/auth/register').send(body).expect(409))
      expectContract(await request(app).post('/api/auth/register').send({}).expect(400))
      expectContract(await request(app).post('/api/auth/register').type('json').send('{ not json').expect(400))
    })

    it('POST /api/auth/login: 200, 400 and 401', async () => {
      const { user, rawPassword } = await createTestUser()

      expectContract(await request(app).post('/api/auth/login').send({ email: user.email, password: rawPassword }).expect(200))
      expectContract(await request(app).post('/api/auth/login').send({}).expect(400))
      expectContract(await request(app).post('/api/auth/login').send({ email: user.email, password: 'wrong' }).expect(401))
    })

    it('POST /api/auth/logout: 204 and 401', async () => {
      const auth = { Authorization: `Bearer ${(await createTestUser()).token}` }

      expectContract(await request(app).post('/api/auth/logout').set(auth).expect(204))
      expectContract(await request(app).post('/api/auth/logout').set(auth).expect(401))
    })

    it('PUT /api/auth/password: 204, 400 (both shapes) and 401', async () => {
      const me = await createTestUser()
      const auth = { Authorization: `Bearer ${me.token}` }
      const body = { currentPassword: me.rawPassword, newPassword: 'BrandNew1!' }

      expectContract(await request(app).put('/api/auth/password').set(auth).send({}).expect(400))
      expectContract(await request(app).put('/api/auth/password').set(auth).send({ ...body, currentPassword: 'wrong' }).expect(400))
      expectContract(await request(app).put('/api/auth/password').send(body).expect(401))
      expectContract(await request(app).put('/api/auth/password').set(auth).send(body).expect(204))

      await db.delete(users).where(eq(users.id, me.user.id))
      expectContract(await request(app).put('/api/auth/password').set(auth).send(body).expect(401))
    })
  })
})
