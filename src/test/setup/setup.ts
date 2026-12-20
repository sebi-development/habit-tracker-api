import { sql } from 'drizzle-orm'
import { execSync } from 'node:child_process'
import db from '../../db/connection.ts'
import { users, habits, entries, tags, habitTags, sessions, scheduledJobs, frequencyEnum } from '../../db/schema.ts'
import { env } from '../../../env.ts'

// Every table in schema.ts. CASCADE handles foreign keys, so order doesn't matter.
const tables = [entries, habitTags, habits, tags, sessions, users, scheduledJobs]

const dropAllTables = async () => {
  for (const table of tables) {
    await db.execute(sql`DROP TABLE IF EXISTS ${table} CASCADE`)
  }
  // Enum types are separate database objects: DROP TABLE leaves them behind.
  await db.execute(sql`DROP TYPE IF EXISTS ${sql.identifier(frequencyEnum.enumName)}`)
}

// Vitest globalSetup: runs once before all test files; the returned function
// runs once after all of them.
export default async function setup() {
  // This wipes the database. If tests were ever started without APP_STAGE=test,
  // env.ts would load .env (your dev DB), so refuse instead.
  if (env.APP_STAGE !== 'test') {
    throw new Error(`Refusing to reset the DB: APP_STAGE is "${env.APP_STAGE}", expected "test"`)
  }

  console.log('Setting up the test db')
  await dropAllTables()

  // DATABASE_URL is passed explicitly on purpose: drizzle-kit loads .env (the
  // dev database) on its own and never overrides a variable that is already
  // set, so without this a bare `APP_STAGE=test drizzle-kit ...` hits dev.
  // --force skips the confirmation prompt, which fails without a TTY (CI).
  execSync('pnpm exec drizzle-kit push --force', {
    stdio: 'inherit',
    env: { ...process.env, APP_STAGE: 'test', DATABASE_URL: env.DATABASE_URL },
  })
  console.log('Test DB ready')

  return async () => {
    await dropAllTables()
    // Close the pool so the process can exit on its own (no process.exit needed).
    await db.$client.end()
  }
}
