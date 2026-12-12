import request from "supertest";
import app from "../server.ts";
import db from "../db/connection.ts";
import { expectContract } from "./setup/contract.ts";

describe('Health Endpoints', () => {
  it('GET /health should report liveness without authentication', async () => {
    const response = await request(app).get('/health').expect(200)

    expect(response.body.status).toBe('ok')
    expect(typeof response.body.uptime).toBe('number')
    expect(response.body.timestamp).toBeDefined()
    expectContract(response)
  })

  it('GET /health/ready should confirm the database is reachable', async () => {
    const response = await request(app).get('/health/ready').expect(200)

    expect(response.body).toMatchObject({ status: 'ok', database: 'up' })
    expectContract(response)
  })

  it('GET /health/ready should answer 503 when the database is down', async () => {
    vi.spyOn(db, 'execute').mockRejectedValueOnce(new Error('connection refused'))

    const response = await request(app).get('/health/ready').expect(503)

    expect(response.body).toEqual({ error: 'Database unavailable' })
    expectContract(response)
  })
})
