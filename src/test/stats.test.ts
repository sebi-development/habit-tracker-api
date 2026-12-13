import request from 'supertest'
import app from '../server.ts'
import { cleanupDatabase, createTestEntry, createTestHabit, createTestUser } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const MISSING_ID = '00000000-0000-0000-0000-000000000000'

// The counting rules are covered by unit/streaks.test.ts. These tests check that the endpoint
// loads the right data, passes it on and protects it.
describe('GET /api/habits/:id/stats', () => {
  // Only `Date` is faked (no timers), so "today" is always Wednesday 2026-11-18.
  beforeEach(() => {
    vi.setSystemTime(new Date('2026-11-18T12:00:00Z'))
  })

  afterEach(async () => {
    vi.useRealTimers()
    await cleanupDatabase()
  })

  it('should return zeros and null for a habit without completions', async () => {
    const me = await createTestUser()
    const habit = await createTestHabit(me.user.id)

    const response = await request(app).get(`/api/habits/${habit.id}/stats`).set(auth(me.token)).expect(200)

    expect(response.body).toEqual({
      stats: {
        currentStreak: 0,
        longestStreak: 0,
        completionsThisPeriod: 0,
        totalCompletions: 0,
        lastCompletedAt: null,
      },
    })
  })

  it('should use the habit\'s own frequency, target and completions', async () => {
    const me = await createTestUser()
    const run = await createTestHabit(me.user.id, { frequency: 'weekly', targetCount: 2 })
    const read = await createTestHabit(me.user.id)

    // This week: 1 of 2 (not done yet). The two weeks before: 2 of 2. Inserted out of order.
    const dates = ['2026-11-10', '2026-11-17', '2026-11-03', '2026-11-12', '2026-11-05']
    for (const date of dates) await createTestEntry(run.id, `${date}T12:00:00Z`)
    await createTestEntry(read.id, '2026-11-18T08:00:00Z') // another habit: must not be counted

    const response = await request(app).get(`/api/habits/${run.id}/stats`).set(auth(me.token)).expect(200)

    expect(response.body.stats).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      completionsThisPeriod: 1,
      totalCompletions: 5,
      lastCompletedAt: '2026-11-17T12:00:00.000Z',
    })
  })

  it('should follow a timezone change right away, with the same token', async () => {
    const me = await createTestUser({ timezone: 'Europe/Bratislava' })
    const habit = await createTestHabit(me.user.id)
    await createTestEntry(habit.id, '2026-11-17T23:30:00Z') // already the 18th in Bratislava

    const completionsToday = async () => {
      const response = await request(app).get(`/api/habits/${habit.id}/stats`).set(auth(me.token)).expect(200)
      return response.body.stats.completionsThisPeriod
    }

    expect(await completionsToday()).toBe(1)

    await request(app).put(`/api/users/${me.user.id}`).set(auth(me.token)).send({ timezone: 'UTC' }).expect(200)

    expect(await completionsToday()).toBe(0)
  })

  it('should return the same 404 for another user\'s habit and a missing one', async () => {
    const me = await createTestUser()
    const other = await createTestUser()
    const habit = await createTestHabit(other.user.id)

    const notMine = await request(app).get(`/api/habits/${habit.id}/stats`).set(auth(me.token)).expect(404)
    const missing = await request(app).get(`/api/habits/${MISSING_ID}/stats`).set(auth(me.token)).expect(404)

    expect(notMine.body).toEqual(missing.body)
  })

  it('should reject a bad id with 400 and a missing token with 401', async () => {
    const me = await createTestUser()

    await request(app).get('/api/habits/abc/stats').set(auth(me.token)).expect(400)
    await request(app).get(`/api/habits/${MISSING_ID}/stats`).expect(401)
  })

  it('should match the OpenAPI document: 200, 400, 401 and 404', async () => {
    const me = await createTestUser()
    const habit = await createTestHabit(me.user.id)
    const url = `/api/habits/${habit.id}/stats`

    expectContract(await request(app).get(url).set(auth(me.token)).expect(200)) // lastCompletedAt: null
    await createTestEntry(habit.id)
    expectContract(await request(app).get(url).set(auth(me.token)).expect(200))
    expectContract(await request(app).get('/api/habits/abc/stats').set(auth(me.token)).expect(400))
    expectContract(await request(app).get(url).expect(401))
    expectContract(await request(app).get(`/api/habits/${MISSING_ID}/stats`).set(auth(me.token)).expect(404))
  })
})
