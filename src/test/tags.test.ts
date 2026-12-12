import request from "supertest";
import app from "../server.ts";
import { addTagsToHabit, cleanupDatabase, createTestHabit, createTestTag, createTestUser } from './setup/dbHelpers.ts'
import { expectContract } from './setup/contract.ts'

const auth = (token: string) => ({ Authorization: `Bearer ${token}` })

describe('Tag Endpoints', () => {
  afterEach(async () => {
    await cleanupDatabase()
  })

  it('should reject requests without a token', async () => {
    await request(app).get('/api/tags').expect(401)
    await request(app).post('/api/tags').send({ name: 'Health' }).expect(401)
  })

  describe('POST /api/tags', () => {
    it('should create a tag owned by the current user, with the default color', async () => {
      const { token, user } = await createTestUser()

      const response = await request(app).post('/api/tags').set(auth(token)).send({ name: 'Health' }).expect(201)

      expect(response.body.tag).toMatchObject({ name: 'Health', color: '#6b7280', userId: user.id })
    })

    it('should accept a custom color', async () => {
      const { token } = await createTestUser()

      const response = await request(app)
        .post('/api/tags')
        .set(auth(token))
        .send({ name: 'Health', color: '#00ff99' })
        .expect(201)

      expect(response.body.tag.color).toBe('#00ff99')
    })

    it('should ignore a userId sent by the client', async () => {
      const me = await createTestUser()
      const other = await createTestUser()

      const response = await request(app)
        .post('/api/tags')
        .set(auth(me.token))
        .send({ name: 'Health', userId: other.user.id })
        .expect(201)

      expect(response.body.tag.userId).toBe(me.user.id)
    })

    it.each([
      { label: 'an empty name', body: { name: '' } },
      { label: 'a missing name', body: {} },
      { label: 'a name that is too long', body: { name: 'x'.repeat(51) } },
      { label: 'a color that is a word', body: { name: 'Health', color: 'red' } },
      { label: 'a color with too few digits', body: { name: 'Health', color: '#12345' } },
      { label: 'a color without the hash', body: { name: 'Health', color: '00ff99' } },
    ])('should reject $label with 400', async ({ body }) => {
      const { token } = await createTestUser()

      await request(app).post('/api/tags').set(auth(token)).send(body).expect(400)
    })

    it('should answer 409 when the same user uses a name twice', async () => {
      const { token } = await createTestUser()
      await request(app).post('/api/tags').set(auth(token)).send({ name: 'Health' }).expect(201)

      const response = await request(app).post('/api/tags').set(auth(token)).send({ name: 'Health' }).expect(409)

      expect(response.body.error).toBe('Tag name already in use')
    })

    it('should let two different users each have a tag with the same name', async () => {
      const anna = await createTestUser()
      const ben = await createTestUser()

      await request(app).post('/api/tags').set(auth(anna.token)).send({ name: 'Health' }).expect(201)
      await request(app).post('/api/tags').set(auth(ben.token)).send({ name: 'Health' }).expect(201)
    })
  })

  describe('GET /api/tags', () => {
    it('should list only my tags, from A to Z', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      await createTestTag(me.user.id, 'Morning')
      await createTestTag(me.user.id, 'Health')
      await createTestTag(other.user.id, 'Secret')

      const response = await request(app).get('/api/tags').set(auth(me.token)).expect(200)

      expect(response.body.tags.map((tag: { name: string }) => tag.name)).toEqual(['Health', 'Morning'])
    })

    it('should return an empty list when I have no tags', async () => {
      const { token } = await createTestUser()

      const response = await request(app).get('/api/tags').set(auth(token)).expect(200)

      expect(response.body.tags).toEqual([])
    })
  })

  describe('PATCH /api/tags/:id', () => {
    it('should update the name and the color', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

      const response = await request(app)
        .patch(`/api/tags/${tag.id}`)
        .set(auth(token))
        .send({ name: 'Fitness', color: '#00ff99' })
        .expect(200)

      expect(response.body.tag).toMatchObject({ id: tag.id, name: 'Fitness', color: '#00ff99' })
    })

    it('should change only the fields that were sent', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

      const response = await request(app).patch(`/api/tags/${tag.id}`).set(auth(token)).send({ color: '#112233' }).expect(200)

      expect(response.body.tag).toMatchObject({ name: 'Health', color: '#112233' })
    })

    it('should return 404 for another user\'s tag and leave it unchanged', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const tag = await createTestTag(other.user.id, 'Secret')

      await request(app).patch(`/api/tags/${tag.id}`).set(auth(me.token)).send({ name: 'Hacked' }).expect(404)

      const response = await request(app).get('/api/tags').set(auth(other.token)).expect(200)
      expect(response.body.tags[0].name).toBe('Secret')
    })

    it('should return 404 for an unknown id', async () => {
      const { token } = await createTestUser()

      await request(app)
        .patch('/api/tags/00000000-0000-0000-0000-000000000000')
        .set(auth(token))
        .send({ name: 'Nope' })
        .expect(404)
    })

    it('should reject an id that is not a UUID, an empty body and a bad color with 400', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

      await request(app).patch('/api/tags/abc').set(auth(token)).send({ name: 'x' }).expect(400)
      await request(app).patch(`/api/tags/${tag.id}`).set(auth(token)).send({}).expect(400)
      await request(app).patch(`/api/tags/${tag.id}`).set(auth(token)).send({ color: 'red' }).expect(400)
    })

    it('should answer 409 when renaming to a name I already have', async () => {
      const { token, user } = await createTestUser()
      await createTestTag(user.id, 'Health')
      const morning = await createTestTag(user.id, 'Morning')

      const response = await request(app).patch(`/api/tags/${morning.id}`).set(auth(token)).send({ name: 'Health' }).expect(409)

      expect(response.body.error).toBe('Tag name already in use')
    })

    it('should allow a name that only another user has', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      await createTestTag(other.user.id, 'Health')
      const mine = await createTestTag(me.user.id, 'Morning')

      await request(app).patch(`/api/tags/${mine.id}`).set(auth(me.token)).send({ name: 'Health' }).expect(200)
    })
  })

  describe('DELETE /api/tags/:id', () => {
    it('should delete my tag', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

      await request(app).delete(`/api/tags/${tag.id}`).set(auth(token)).expect(204)

      const response = await request(app).get('/api/tags').set(auth(token)).expect(200)
      expect(response.body.tags).toEqual([])
    })

    it('should return 404 for another user\'s tag and not delete it', async () => {
      const me = await createTestUser()
      const other = await createTestUser()
      const tag = await createTestTag(other.user.id, 'Secret')

      await request(app).delete(`/api/tags/${tag.id}`).set(auth(me.token)).expect(404)

      const response = await request(app).get('/api/tags').set(auth(other.token)).expect(200)
      expect(response.body.tags).toHaveLength(1)
    })

    it('should return 400 for an id that is not a UUID', async () => {
      const { token } = await createTestUser()

      await request(app).delete('/api/tags/abc').set(auth(token)).expect(400)
    })

    it('should keep the habits that used the tag and only remove the link', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')
      const habit = await createTestHabit(user.id, { name: 'Run' })
      await addTagsToHabit(habit.id, [tag.id])

      await request(app).delete(`/api/tags/${tag.id}`).set(auth(token)).expect(204)

      const response = await request(app).get(`/api/habits/${habit.id}`).set(auth(token)).expect(200)
      expect(response.body.habit.name).toBe('Run')
      expect(response.body.habit.tags).toEqual([])
    })
  })

  describe('matches the OpenAPI document', () => {
    const unknownId = '00000000-0000-0000-0000-000000000000'

    it('GET /api/tags: 200 and 401', async () => {
      const { token, user } = await createTestUser()
      await createTestTag(user.id, 'Health')

      expectContract(await request(app).get('/api/tags').set(auth(token)).expect(200))
      expectContract(await request(app).get('/api/tags').expect(401))
    })

    it('POST /api/tags: 201, 400, 401 and 409', async () => {
      const { token } = await createTestUser()

      expectContract(await request(app).post('/api/tags').set(auth(token)).send({ name: 'Health' }).expect(201))
      expectContract(await request(app).post('/api/tags').set(auth(token)).send({ name: '' }).expect(400))
      expectContract(await request(app).post('/api/tags').send({ name: 'Health' }).expect(401))
      expectContract(await request(app).post('/api/tags').set(auth(token)).send({ name: 'Health' }).expect(409))
    })

    it('PATCH /api/tags/{id}: 200, 400, 401, 404 and 409', async () => {
      const { token, user } = await createTestUser()
      await createTestTag(user.id, 'Health')
      const tag = await createTestTag(user.id, 'Morning')

      expectContract(await request(app).patch(`/api/tags/${tag.id}`).set(auth(token)).send({ color: '#112233' }).expect(200))
      expectContract(await request(app).patch(`/api/tags/${tag.id}`).send({ name: 'x' }).expect(401))
      expectContract(await request(app).patch('/api/tags/abc').set(auth(token)).send({ name: 'x' }).expect(400))
      expectContract(await request(app).patch(`/api/tags/${unknownId}`).set(auth(token)).send({ name: 'x' }).expect(404))
      expectContract(await request(app).patch(`/api/tags/${tag.id}`).set(auth(token)).send({ name: 'Health' }).expect(409))
    })

    it('DELETE /api/tags/{id}: 204, 400, 401 and 404', async () => {
      const { token, user } = await createTestUser()
      const tag = await createTestTag(user.id, 'Health')

      expectContract(await request(app).delete(`/api/tags/${tag.id}`).expect(401))
      expectContract(await request(app).delete(`/api/tags/${tag.id}`).set(auth(token)).expect(204))
      expectContract(await request(app).delete('/api/tags/abc').set(auth(token)).expect(400))
      expectContract(await request(app).delete(`/api/tags/${unknownId}`).set(auth(token)).expect(404))
    })
  })
})
