import request from "supertest";
import app from "../server.ts";
import { cleanupDatabase, createTestEntry, createTestHabit, createTestUser } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })
const MISSING_ID = '00000000-0000-0000-0000-000000000000'

describe('Entry Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  describe('GET /api/habits/:id/entries', () => {
    // My habit "Run" with five completions, two of them exactly ON a range boundary:
    //
    //   Oct 30     Nov 1          Nov 15      Nov 30      Dec 1
    //   12:00      00:00:00       12:00       12:00       00:00:00
    //   ──●─────────●──────────────●───────────●───────────●──────▶
    //               ▲ from=Nov 1 INCLUDES it                ▲ to=Dec 1 EXCLUDES it
    //
    // plus one completion of ANOTHER habit of mine, which must never show up here.
    const dates = [
      '2026-10-30T12:00:00.000Z',
      '2026-11-01T00:00:00.000Z',
      '2026-11-15T12:00:00.000Z',
      '2026-11-30T12:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
    ]
    let token: string
    let runId: string

    beforeEach(async () => {
      const me = await createTestUser()
      token = me.token

      const run = await createTestHabit(me.user.id, { name: 'Run' })
      const read = await createTestHabit(me.user.id, { name: 'Read' })
      runId = run.id

      for (const date of dates) await createTestEntry(run.id, date)
      await createTestEntry(read.id, '2026-11-15T12:00:00.000Z')
    })

    // The completion dates in a response, in the order the API sent them.
    const datesOf = (response: request.Response): string[] =>
      response.body.entries.map((entry: { completionDate: string }) => entry.completionDate)

    it('should list the entries of the habit, newest first', async () => {
      const response = await request(app).get(`/api/habits/${runId}/entries`).set(auth(token)).expect(200)

      expect(datesOf(response)).toEqual([...dates].reverse())
    })

    it('should include an entry that is exactly on `from`', async () => {
      const response = await request(app).get(`/api/habits/${runId}/entries?from=2026-11-01`).set(auth(token)).expect(200)

      expect(datesOf(response)).toEqual([dates[4], dates[3], dates[2], dates[1]])
    })

    it('should exclude an entry that is exactly on `to`', async () => {
      const response = await request(app).get(`/api/habits/${runId}/entries?to=2026-12-01`).set(auth(token)).expect(200)

      expect(datesOf(response)).toEqual([dates[3], dates[2], dates[1], dates[0]])
    })

    it('should return exactly November for from=2026-11-01&to=2026-12-01', async () => {
      const response = await request(app)
        .get(`/api/habits/${runId}/entries?from=2026-11-01&to=2026-12-01`)
        .set(auth(token))
        .expect(200)

      expect(datesOf(response)).toEqual([dates[3], dates[2], dates[1]])
    })

    it('should read dates in the user\'s timezone, and exact timestamps as sent', async () => {
      const me = await createTestUser({ timezone: 'Europe/Bratislava' })
      const habit = await createTestHabit(me.user.id)
      const [october, november, december] = [
        '2026-10-31T22:59:59.000Z', // one second before November starts in Bratislava
        '2026-10-31T23:00:00.000Z', // November 1st, 00:00 in Bratislava
        '2026-11-30T23:00:00.000Z', // December 1st, 00:00 in Bratislava
      ]
      for (const date of [october, november, december]) await createTestEntry(habit.id, date)

      const list = async (query: Record<string, string>) =>
        datesOf(await request(app).get(`/api/habits/${habit.id}/entries`).query(query).set(auth(me.token)).expect(200))

      expect(await list({ from: '2026-11-01', to: '2026-12-01' })).toEqual([november])
      expect(await list({ from: '2026-11-01T00:00:00Z' })).toEqual([december])
      expect(await list({ to: '2026-11-01T00:00:00+01:00' })).toEqual([october])
    })

    it('should return only the newest entries when limit is smaller', async () => {
      const response = await request(app).get(`/api/habits/${runId}/entries?limit=2`).set(auth(token)).expect(200)

      expect(datesOf(response)).toEqual([dates[4], dates[3]])
    })

    it('should return an empty list for a range with no entries', async () => {
      const response = await request(app)
        .get(`/api/habits/${runId}/entries?from=2027-01-01`)
        .set(auth(token))
        .expect(200)

      expect(response.body.entries).toEqual([])
    })

    it('should return 404 for another user\'s habit', async () => {
      const other = await createTestUser()

      await request(app).get(`/api/habits/${runId}/entries`).set(auth(other.token)).expect(404)
    })

    it('should return 404 for a habit that does not exist', async () => {
      await request(app).get(`/api/habits/${MISSING_ID}/entries`).set(auth(token)).expect(404)
    })

    it.each([
      'from=2026-12-01&to=2026-11-01',
      'from=yesterday',
      'to=not-a-date',
      'from=2026-02-30',
      'from=2026-11-01T00:00:00',
      'limit=0',
      'limit=101',
      'limit=abc',
    ])('should reject "%s" with 400', async (query) => {
      await request(app).get(`/api/habits/${runId}/entries?${query}`).set(auth(token)).expect(400)
    })

    it('should return 400 for a habit id that is not a UUID', async () => {
      await request(app).get('/api/habits/abc/entries').set(auth(token)).expect(400)
    })
  })

  describe('DELETE /api/habits/:id/entries/:entryId', () => {
    // Two habits of mine with one entry each, and one habit of another user's with an entry:
    //
    //   me:     Run  ── runEntry          Read ── readEntry
    //   other:  Swim ── swimEntry
    let me: Awaited<ReturnType<typeof createTestUser>>
    let other: Awaited<ReturnType<typeof createTestUser>>
    let runId: string
    let runEntryId: string
    let readId: string
    let readEntryId: string
    let swimId: string
    let swimEntryId: string

    beforeEach(async () => {
      me = await createTestUser()
      other = await createTestUser()

      const run = await createTestHabit(me.user.id, { name: 'Run' })
      const read = await createTestHabit(me.user.id, { name: 'Read' })
      const swim = await createTestHabit(other.user.id, { name: 'Swim' })
      runId = run.id
      readId = read.id
      swimId = swim.id

      runEntryId = (await createTestEntry(run.id)).id
      readEntryId = (await createTestEntry(read.id)).id
      swimEntryId = (await createTestEntry(swim.id)).id
    })

    const entryIdsOf = async (token: string, habitId: string): Promise<string[]> => {
      const response = await request(app).get(`/api/habits/${habitId}/entries`).set(auth(token)).expect(200)
      return response.body.entries.map((entry: { id: string }) => entry.id)
    }

    it('should delete my entry and leave everything else alone', async () => {
      await request(app).delete(`/api/habits/${runId}/entries/${runEntryId}`).set(auth(me.token)).expect(204)

      expect(await entryIdsOf(me.token, runId)).toEqual([])
      expect(await entryIdsOf(me.token, readId)).toEqual([readEntryId])
      // The habit itself is still there.
      await request(app).get(`/api/habits/${runId}`).set(auth(me.token)).expect(200)
    })

    it('should return 404 for an entry of another user\'s habit and not delete it', async () => {
      await request(app).delete(`/api/habits/${swimId}/entries/${swimEntryId}`).set(auth(me.token)).expect(404)

      expect(await entryIdsOf(other.token, swimId)).toEqual([swimEntryId])
    })

    it('should return 404 when the entry belongs to a different habit than the one in the URL', async () => {
      // readEntry is mine, but it is not an entry of Run.
      await request(app).delete(`/api/habits/${runId}/entries/${readEntryId}`).set(auth(me.token)).expect(404)

      expect(await entryIdsOf(me.token, readId)).toEqual([readEntryId])
    })

    it('should return 404 for an entry that does not exist', async () => {
      await request(app).delete(`/api/habits/${runId}/entries/${MISSING_ID}`).set(auth(me.token)).expect(404)
    })

    it('should return 400 for ids that are not UUIDs', async () => {
      await request(app).delete(`/api/habits/${runId}/entries/abc`).set(auth(me.token)).expect(400)
      await request(app).delete(`/api/habits/abc/entries/${runEntryId}`).set(auth(me.token)).expect(400)
    })
  })

  describe('PATCH /api/habits/:id/entries/:entryId', () => {
    it('should change only the fields that were sent', async () => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      const entry = await createTestEntry(habit.id, '2026-11-15T12:00:00.000Z', 'Ran 50 km')

      const response = await request(app)
        .patch(`/api/habits/${habit.id}/entries/${entry.id}`)
        .set(auth(me.token))
        .send({ note: '  Ran 5 km  ' })
        .expect(200)

      expect(response.body.entry).toMatchObject({
        id: entry.id,
        note: 'Ran 5 km',
        completionDate: '2026-11-15T12:00:00.000Z',
      })
    })

    it('should move the completion to another date', async () => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      const entry = await createTestEntry(habit.id, '2026-11-15T12:00:00.000Z', 'Ran 5 km')

      const response = await request(app)
        .patch(`/api/habits/${habit.id}/entries/${entry.id}`)
        .set(auth(me.token))
        .send({ completionDate: '2026-11-14T18:00:00.000Z' })
        .expect(200)

      expect(response.body.entry).toMatchObject({ note: 'Ran 5 km', completionDate: '2026-11-14T18:00:00.000Z' })
    })

    it('should return 404 for someone else\'s entry, or one of a different habit, and change nothing', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const run = await createTestHabit(me.user.id)
      const read = await createTestHabit(me.user.id)
      const swim = await createTestHabit(other.user.id)
      const readEntry = await createTestEntry(read.id, '2026-11-15T12:00:00.000Z', 'mine')
      const swimEntry = await createTestEntry(swim.id, '2026-11-15T12:00:00.000Z', 'theirs')

      const patch = (habitId: string, entryId: string) =>
        request(app).patch(`/api/habits/${habitId}/entries/${entryId}`).set(auth(me.token)).send({ note: 'hacked' })

      await patch(swim.id, swimEntry.id).expect(404)
      await patch(run.id, readEntry.id).expect(404)
      await patch(run.id, MISSING_ID).expect(404)

      const notes = async (token: string, habitId: string) =>
        (await request(app).get(`/api/habits/${habitId}/entries`).set(auth(token))).body.entries.map(
          (entry: { note: string }) => entry.note,
        )
      expect(await notes(other.token, swim.id)).toEqual(['theirs'])
      expect(await notes(me.token, read.id)).toEqual(['mine'])
    })

    it('should not move a completion into a period that is already full', async () => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      await createTestEntry(habit.id, '2026-11-14T12:00:00.000Z')
      const entry = await createTestEntry(habit.id, '2026-11-15T12:00:00.000Z')
      const move = (completionDate: string) =>
        request(app).patch(`/api/habits/${habit.id}/entries/${entry.id}`).set(auth(me.token)).send({ completionDate })

      await move('2026-11-14T18:00:00.000Z').expect(409)
      await move('2026-11-15T18:00:00.000Z').expect(200)
      await move('2026-11-13T18:00:00.000Z').expect(200)
    })

    it('should still edit completions in a period that is over its target', async () => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      await createTestEntry(habit.id, '2026-11-15T08:00:00.000Z')
      const entry = await createTestEntry(habit.id, '2026-11-15T12:00:00.000Z')
      const patch = (body: object) =>
        request(app).patch(`/api/habits/${habit.id}/entries/${entry.id}`).set(auth(me.token)).send(body)

      await patch({ note: 'Second run' }).expect(200)
      await patch({ completionDate: '2026-11-15T13:00:00.000Z' }).expect(200)
    })

    it('should return 404, not 409, for a missing entry moved into a full period', async () => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      await createTestEntry(habit.id, '2026-11-15T12:00:00.000Z')

      await request(app)
        .patch(`/api/habits/${habit.id}/entries/${MISSING_ID}`)
        .set(auth(me.token))
        .send({ completionDate: '2026-11-15T13:00:00.000Z' })
        .expect(404)
    })

    it.each([
      ['an empty body', {}],
      ['a null note', { note: null }],
      ['a blank note', { note: '   ' }],
      ['a date in the future', { completionDate: '2099-01-01T00:00:00Z' }],
    ])('should reject %s with 400', async (_case, body) => {
      const me = await createTestUser()
      const habit = await createTestHabit(me.user.id)
      const entry = await createTestEntry(habit.id)

      await request(app).patch(`/api/habits/${habit.id}/entries/${entry.id}`).set(auth(me.token)).send(body).expect(400)
    })
  })

  describe('matches the OpenAPI document', () => {
    it('GET /api/habits/{id}/entries: 200, 400 (both shapes), 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      await createTestEntry(habit.id, '2026-11-15T12:00:00Z', 'Felt good')
      await createTestEntry(habit.id, '2026-11-16T12:00:00Z')
      const url = `/api/habits/${habit.id}/entries`

      expectContract(await request(app).get(url).set(auth(token)).expect(200))
      expectContract(await request(app).get(`${url}?from=yesterday`).set(auth(token)).expect(400))
      expectContract(await request(app).get(`${url}?from=2026-11-20&to=2026-11-01`).set(auth(token)).expect(400))
      expectContract(await request(app).get(url).expect(401))
      expectContract(await request(app).get(`/api/habits/${MISSING_ID}/entries`).set(auth(token)).expect(404))
    })

    it('PATCH /api/habits/{id}/entries/{entryId}: 200, 400, 401, 404 and 409', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      const entry = await createTestEntry(habit.id, '2026-11-15T12:00:00Z')
      await createTestEntry(habit.id, '2026-11-16T12:00:00Z')
      const url = `/api/habits/${habit.id}/entries/${entry.id}`
      const body = { note: 'Felt good' }

      expectContract(await request(app).patch(url).set(auth(token)).send(body).expect(200))
      expectContract(await request(app).patch(url).set(auth(token)).send({}).expect(400))
      expectContract(await request(app).patch(url).send(body).expect(401))
      expectContract(await request(app).patch(`/api/habits/${habit.id}/entries/${MISSING_ID}`).set(auth(token)).send(body).expect(404))
      expectContract(await request(app).patch(url).set(auth(token)).send({ completionDate: '2026-11-16T13:00:00Z' }).expect(409))
    })

    it('DELETE /api/habits/{id}/entries/{entryId}: 204, 400, 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const habit = await createTestHabit(user.id)
      const entry = await createTestEntry(habit.id)
      const url = `/api/habits/${habit.id}/entries/${entry.id}`

      expectContract(await request(app).delete(url).expect(401))
      expectContract(await request(app).delete(url).set(auth(token)).expect(204))
      expectContract(await request(app).delete(url).set(auth(token)).expect(404))
      expectContract(await request(app).delete(`/api/habits/${habit.id}/entries/abc`).set(auth(token)).expect(400))
    })
  })
})
