import bcrypt from 'bcrypt'
import db from "./connection.ts";
import { users, habits, entries, tags, habitTags } from './schema.ts'
import { env, isProd } from '../../env.ts'

const seed = async () => {
  // The first thing seed does is delete every row
  if (isProd()) throw new Error('Refusing to seed: APP_STAGE is production')

  console.log('Starting db seed...');
  try {
    console.log('Clearing existing data...');
    await db.delete(entries)
    await db.delete(habitTags)
    await db.delete(habits)
    await db.delete(users)
    await db.delete(tags)

    console.log('Creating demo users...');
    const [demoUser] = await db.insert(users).values({
      email: 'demo@app.com',
      password: await bcrypt.hash('password', env.BCRYPT_ROUNDS),
      firstName: 'demo',
      lastName: 'person',
      username: 'demo'
    }).returning()

    console.log('Creating tags...');
    const [healthTags] = await db.insert(tags).values({ userId: demoUser.id, name: 'Health', color: '#f0f0f0' }).returning()

    console.log('Creating habits...');
    const [exerciseHabit] = await db.insert(habits).values({ userId: demoUser.id, name: 'Exercise', description: 'Daily workout', frequency: 'daily', targetCount: 1 }).returning()

    await db.insert(habitTags).values({ habitId: exerciseHabit.id, tagId: healthTags.id })

    console.log('Adding completion entries...');

    const today = new Date()
    today.setHours(12, 0, 0, 0)

    for (let i = 0; i < 7; i++) {
      const date = new Date(today)
      date.setDate(date.getDate() - i)
      await db.insert(entries).values({
        habitId: exerciseHabit.id,
        completionDate: date
      })
    }

    console.log('DB seeded successfully');
  } catch (e) {
    console.log('Seed failed', e);
    process.exit(1)
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  seed().then(() => process.exit(0)).catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}

export default seed
