# Habit Tracker API

[![CI](https://github.com/sebi-development/habit-tracker-api/actions/workflows/ci.yml/badge.svg)](https://github.com/sebi-development/habit-tracker-api/actions/workflows/ci.yml)

**Live API:** https://habit-api-6lqk.onrender.com ([health check](https://habit-api-6lqk.onrender.com/health/ready))

> Hosted on a free tier, so the first request after a period of inactivity can take up to a minute while the service and database wake up.

A REST API for tracking daily habits, built with Node.js, Express 5, PostgreSQL and TypeScript. Users register, log in with JWT authentication and manage their own habits and tags.

The focus of the project is a production-style backend: end-to-end type safety, request validation, centralized error handling, rate limiting and an integration test suite that runs against a real database.

## Tech stack

| Area | Choice |
| --- | --- |
| Runtime | Node.js 24 (runs TypeScript directly, no build step) |
| Framework | Express 5 |
| Database | PostgreSQL ([Neon](https://neon.tech)) with [Drizzle ORM](https://orm.drizzle.team) |
| Validation | Zod, with request types inferred from the same schemas |
| Auth | JWT (`jose`, HS256) and bcrypt password hashing |
| Security | Helmet, CORS allow-list, rate limiting |
| Testing | Vitest and Supertest against a separate test database |

## Features

- **Auth:** register and log in with an email or a username. Passwords are hashed with bcrypt, and failed logins return the same error for an unknown user and a wrong password so accounts can't be enumerated.
- **Habits:** create, list, view, update and delete habits, and log completions against them. Habits belong to a user and can be tagged with the user's own tags. Every query is scoped to the authenticated user, so one user can never read or change another's data.
- **Validation:** every request body and URL parameter is checked with Zod. Unknown fields are stripped, so a client can't set fields such as `userId`.
- **Error handling:** controllers have no `try/catch`. Express 5 forwards thrown errors to a single handler that maps them to the right status code, including Postgres unique (409) and foreign key (400) violations, and never leaks internals on a 500.
- **Tags:** every tag belongs to one user, and names are unique per user (two users can both have "Health"). A habit can only use your own tags: a tag id that is unknown, deleted or someone else's gets the same `400`, so tag ids can't be probed.
- **Safe writes:** multi-table changes (a habit and its tags) run in a transaction.
- **Privacy:** other users only ever see your `id`, `username` and join date. Email and name are visible to you alone, and the password hash is never selected from the database.
- **Background jobs:** a small scheduler runs maintenance work, such as deleting expired sessions, at most once per interval even with several instances running. See [Background jobs](#background-jobs).
- **Production hardening:** per-IP rate limits (stricter on `/api/auth`), request size limit, CORS allow-list, graceful shutdown on `SIGTERM`, and a database pool that survives dropped connections.

## API

Base path: `/api`. Protected routes need `Authorization: Bearer <token>`.

This table is an overview. The full reference, with every request, response and status code, is the generated [OpenAPI document](generated/openapi.json).

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | no | Liveness check (uptime and timestamp) |
| GET | `/health/ready` | no | Readiness check: 200 if the database is reachable, 503 if not |
| POST | `/api/auth/register` | no | Create an account, returns the user and a token |
| POST | `/api/auth/login` | no | Log in with `email` or `username` plus `password` |
| POST | `/api/auth/logout` | yes | Log out this device; its token stops working right away (204) |
| GET | `/api/auth/sessions` | yes | List my logged-in devices (OS, browser, IP, last used, which one is this device) |
| DELETE | `/api/auth/sessions/:id` | yes | Log out one of my devices |
| DELETE | `/api/auth/sessions` | yes | Log out all my other devices; this one stays logged in (204) |
| PUT | `/api/auth/email` | yes | Change your email with `email` and `currentPassword` (204) |
| PUT | `/api/auth/password` | yes | Change your password with `currentPassword` and `newPassword`; logs out your other devices (204) |
| GET | `/api/habits` | yes | List your habits with their tags. Filter, sort and page through them (see below) |
| POST | `/api/habits` | yes | Create a habit; `frequency` is `daily`, `weekly` or `monthly`; optional `tagIds` (your own tags) |
| GET | `/api/habits/:id` | yes | One habit with its tags and its 30 most recent completions |
| PATCH | `/api/habits/:id` | yes | Update any habit fields; `tagIds` replaces its tags (your own tags only) |
| DELETE | `/api/habits/:id` | yes | Delete a habit and its completions (204) |
| POST | `/api/habits/:id/complete` | yes | Log a completion; optional `note` and past `completionDate` (409 once the period's target is reached) |
| GET | `/api/habits/:id/entries` | yes | List a habit's completions, newest first; optional `from` (inclusive), `to` (exclusive) and `limit`; plain dates use your timezone |
| GET | `/api/habits/:id/stats` | yes | Current and longest streak, completions this period and in total, counted in your timezone |
| PATCH | `/api/habits/:id/entries/:entryId` | yes | Edit one of your completions (`note`, `completionDate`); 409 when moving it into a full period |
| DELETE | `/api/habits/:id/entries/:entryId` | yes | Delete one of your completions (204) |
| GET | `/api/tags` | yes | List your tags, A to Z |
| POST | `/api/tags` | yes | Create a tag: `name` (unique per user) and optional `color` as `#rrggbb` |
| PATCH | `/api/tags/:id` | yes | Rename or recolor your tag (409 if you already have that name) |
| DELETE | `/api/tags/:id` | yes | Delete your tag; habits keep existing, only the link goes (204) |
| GET | `/api/users/:id` | yes | Your full profile for your own id, public fields for anyone else's |
| PUT | `/api/users/:id` | yes | Update your own profile, except email and password (403 for anyone else's) |
| DELETE | `/api/users/:id` | yes | Delete your own account with all its habits, completions and tags; needs `currentPassword` (204) |

### Listing habits: filters, sorting and pagination

`GET /api/habits` accepts these optional query parameters:

| Parameter | Values | Default | Description |
| --- | --- | --- | --- |
| `frequency` | `daily`, `weekly`, `monthly` | | Only habits with this frequency |
| `isActive` | `true`, `false` | | Only active or only inactive habits |
| `tagId` | a tag id | | Only habits that have this tag (they still return all of their tags) |
| `sort` | `createdAt`, `name` | `createdAt` | What to sort by |
| `order` | `asc`, `desc` | `desc` | Sort direction |
| `limit` | 1 to 100 | `20` | Habits per page |
| `cursor` | a habit id | | Continue after this habit (see below) |

Pagination is cursor based. The response includes `pagination.nextCursor`, the id of the last habit on the page. Send it back as `?cursor=<nextCursor>` to get the next page, and stop when `hasMore` is `false`. Unlike offset paging, pages don't shift or repeat when habits are added in between.

```json
{
  "habits": [ ... ],
  "pagination": { "limit": 20, "hasMore": true, "nextCursor": "3f1c..." }
}
```

A cursor that doesn't match one of your habits (unknown, deleted, or someone else's) returns the same `400 Invalid cursor`, so it can't be used to find out which ids exist.

Try it against the live API (replace the URL with `http://localhost:3000` to run it locally):

```bash
# Register
curl -X POST https://habit-api-6lqk.onrender.com/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"me@example.com","username":"me","password":"Supersecret1!","timezone":"Europe/Bratislava"}'

# Create a habit (use the token from the response above)
curl -X POST https://habit-api-6lqk.onrender.com/api/habits \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <token>" \
  -d '{"name":"Read 20 pages","frequency":"daily","targetCount":1}'
```

Errors share one shape: `{ "error": "message" }`. Validation errors add `details` with one entry per invalid field.

### OpenAPI and types for the frontend

The Zod schemas that validate requests also generate an OpenAPI 3.1 document, and contract tests check that real responses match it. `pnpm api:generate` writes two files:

- `generated/openapi.json`: import it into Postman or Insomnia to try the API. Outside production it is also served at `/openapi.json`.
- `generated/api.d.ts`: TypeScript types for a client, for example with [`openapi-fetch`](https://openapi-ts.dev/openapi-fetch/):

```ts
import createClient from 'openapi-fetch'
import type { paths } from './api'

const api = createClient<paths>({ baseUrl, headers: { Authorization: `Bearer ${token}` } })

const { data, error } = await api.GET('/api/habits', { params: { query: { frequency: 'daily' } } })
```

## Getting started

Requirements: Node.js 24.3 or newer, [pnpm](https://pnpm.io) and a PostgreSQL database.

```bash
git clone https://github.com/sebi-development/habit-tracker-api.git
cd habit-tracker-api
pnpm install

cp .env.example .env     # then fill in DATABASE_URL and JWT_SECRET
pnpm db:push             # create the tables
pnpm db:seed             # optional: demo user (demo@app.com / password)
pnpm dev
```

The API is now running at `http://localhost:3000`.

### Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string (`postgresql://...`) |
| `JWT_SECRET` | yes | At least 32 characters. Generate with `openssl rand -hex 32` |
| `NODE_ENV` | no | Set to `production` when deployed |
| `PORT` | no | Defaults to `3000` |
| `JWT_EXPIRES_IN` | no | Token lifetime, defaults to `7d` |
| `BCRYPT_ROUNDS` | no | bcrypt cost from 10 to 20, defaults to `12` |
| `ALLOWED_ORIGINS` | no | Comma separated browser origins allowed by CORS. In production, only these are allowed |
| `RATE_LIMIT_WINDOW_MS` | no | Rate limit window, defaults to 15 minutes |
| `RATE_LIMIT_MAX_REQUESTS` | no | Requests per window per IP, defaults to `100` (`/api/auth` is capped at 20) |

Variables are validated with Zod at startup, so the app refuses to boot with a clear message if one is missing or invalid.

### Scripts

| Script | Description |
| --- | --- |
| `pnpm dev` | Start with auto-reload |
| `pnpm start` | Start for production |
| `pnpm typecheck` | Type-check the whole project |
| `pnpm jobs:run` | Run the background jobs that are due; `pnpm jobs:run <name>` runs one job now |
| `pnpm api:generate` | Regenerate the OpenAPI document and the frontend types in `generated/` |
| `pnpm test` | Run the whole test suite |
| `pnpm test tags` | Run only the test files whose path contains `tags` (several names allowed) |
| `pnpm test:unit` | Run only the unit tests (no database) |
| `pnpm test:integration` | Run only the integration tests (needs the test database) |
| `pnpm test:coverage` | Run the tests with a coverage report |
| `pnpm db:generate` | Generate a SQL migration from schema changes |
| `pnpm db:migrate` | Apply migrations (use this in production) |
| `pnpm db:push` | Sync the schema straight to the database (development only) |
| `pnpm db:studio` | Browse the data in Drizzle Studio |
| `pnpm db:seed` | Reset the database to demo data (refuses to run in production) |

## Testing

Tests are integration tests: Supertest sends real HTTP requests through the Express app to a real PostgreSQL database.

```bash
cp .env.example .env.test   # point DATABASE_URL at a separate, disposable database
pnpm test
```

Unit tests live in `src/test/unit` and need no database; everything else in `src/test` is an integration test.

### Continuous integration

Every push to `main` and every pull request runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) in two stages:

1. **Typecheck and unit tests** (no database, under a minute). It also fails when `generated/` is out of date.
2. **Integration tests** against a throwaway PostgreSQL 17 service container. This stage only starts when the first one passes, and it uploads the coverage report as the `coverage-report` artifact on the run's page.

Node comes from `.node-version`, pnpm from `packageManager`, and `pnpm install --frozen-lockfile` fails if `pnpm-lock.yaml` doesn't match `package.json`. `devEngines` in `package.json` makes `pnpm install` refuse a Node version below the supported one.

`pnpm test` always runs with `APP_STAGE=test`, so it loads `.env.test` and never touches your development data. Before any integration test runs, a global setup rebuilds the schema in the test database, and it refuses to run if the stage isn't `test`, because it drops every table. After the run it drops them again.

## Background jobs

Jobs live in `src/jobs`, and each one is registered in `src/jobs/index.ts` with a name, an interval and a timeout. Right now there is one: `cleanup-expired-sessions` deletes expired sessions once a day. Expired sessions are already rejected on every request, so this keeps the table small and removes IP addresses and device details that are no longer needed.

- **Once, even with several instances.** The `scheduled_jobs` table stores when each job is next due. Before a job runs, it is claimed with a single `INSERT ... ON CONFLICT DO UPDATE ... WHERE next_run_at <= now`. If two instances try at the same moment, only one gets a row back.
- **Started by the API.** `src/index.ts` checks for due jobs at startup and then as often as the most frequent job needs. Each check costs one query per job, with no polling every minute in between.
- **Can't take the API down.** A job that throws is logged and saved in `last_error`. A job that hangs counts as failed at its timeout and gets a signal to stop. The timeout is always shorter than the job's interval, so one run is over before the next is due. Jobs that are due at the same time run in parallel.
- **Runs without the API too.** `pnpm jobs:run` runs the due jobs once and exits with code 1 if one fails, so an external scheduler can call it.

On Render's free plan the web service sleeps after 15 minutes without requests, and a sleeping instance runs no timers. Jobs then run when the next request wakes it up. For a fixed schedule, add a Render Cron Job that runs `pnpm jobs:run`.

## Deploying to Render

1. Create a PostgreSQL database for production (a separate one from development) and copy its connection string.
2. Create a **Web Service** from this repository with:
   - **Build command:** `pnpm install --frozen-lockfile --prod=false && pnpm db:migrate`
   - **Start command:** `pnpm start`
   - **Health check path:** `/health` (use this one, not `/health/ready`, which wakes a serverless database on every poll)
3. Add the environment variables: `NODE_ENV=production`, `DATABASE_URL`, `JWT_SECRET`, and `ALLOWED_ORIGINS` with your frontend's URL.

The build installs dev dependencies because `drizzle-kit`, which applies the migrations, is one. The `.node-version` file selects Node 24. Migrations run on every deploy and are skipped when there is nothing new.

## Project structure

```
src/
  controllers/   request handlers
  db/            Drizzle schema, connection and seed script
  docs/          OpenAPI document: response schemas and route descriptions
  middleware/    auth, validation, error handling
  routes/        route definitions
  services/      rules shared by several controllers (completion limits, sessions)
  jobs/          background jobs, the runner and the scheduler
  utils/         JWT, password hashing, error helpers
  validation/    Zod schemas for everything a client may send
  test/          integration tests and test database helpers
migrations/      generated SQL migrations
generated/       OpenAPI document and client types (do not edit)
scripts/         generates the files in generated/, runs jobs from the command line
env.ts           validated environment configuration
```

## Design notes

- **One schema, several jobs.** The Zod schemas in `src/validation` validate requests, provide the controllers' TypeScript types through `z.infer`, and generate the OpenAPI document and the frontend types, so none of them can drift apart.
- **Documentation that tests protect.** Response schemas are strict, so a response with an undocumented field, such as a leaked password hash, fails a contract test.
- **Ownership in the query.** Updates filter on both the habit id and the authenticated user's id. Someone else's habit simply isn't found, which returns 404 without revealing that it exists.
- **No `catchAsync` wrapper.** Express 5 handles rejected promises in async handlers itself, so a global error handler is all that's needed.
