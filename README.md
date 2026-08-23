# TaskFlow Backend

Task/project management API with organizations, projects, tasks, task
assignment, and asynchronous email notifications on assignment (BullMQ +
Redis + Transactional Outbox — see [docs/architecture.md](docs/architecture.md)).

## Prerequisites

- **Node.js 24** (this project is developed against 24; Prisma 7's query
  engine needs a modern V8, so Node 16 will fail with a WebAssembly
  error — 22+ also works if 24 isn't available). If you use `nvm`, the
  version is pinned in `.nvmrc` — just run `nvm use`.
- **Docker** + **Docker Compose** (for PostgreSQL and Redis — or install
  both natively if you'd rather not use Docker for them).

## Local setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```
   Then fill in the required values (see table below) — `openssl rand
   -hex 32` works well for the two secrets.

   | Variable | Required? | Purpose |
   |---|---|---|
   | `POSTGRES_USER` | Yes | Postgres username (used by both the `postgres` container and `DATABASE_URL`) |
   | `POSTGRES_PASSWORD` | Yes | Postgres password — set this to something real |
   | `POSTGRES_DB` | Yes | Postgres database name |
   | `DATABASE_URL` | Yes | Full Postgres connection string Prisma uses — must match the three vars above plus the port below |
   | `POSTGRES_HOST_PORT` | No (default `5432`) | Host-side port Postgres is published on via Docker Compose — only set this if `5432` is already taken on your machine |
   | `ACCESS_TOKEN_SECRET` | Yes | Signing secret for JWT access tokens — set this to something real |
   | `REFRESH_TOKEN_SECRET` | Yes | Signing secret for JWT refresh tokens — set this to something real |
   | `REDIS_URL` | Yes | Redis connection string (BullMQ, dedup lock, auth cache) |

   `.env.example` also lists several optional tuning variables (email
   rate limit, retry/dedup windows, worker concurrency) — all have
   working defaults in `src/config/queue.ts`, so they only need setting
   if you want to change that behavior.

3. **Start PostgreSQL and Redis**
   ```bash
   docker compose up -d postgres redis
   ```

4. **Run database migrations and generate the Prisma client**
   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```

5. **Start the API**
   ```bash
   npm run dev
   ```
   Running on `http://localhost:3000`. Swagger UI is at
   `http://localhost:3000/api-docs`.

6. **Start the worker** (separate terminal — required for assignment
   emails to actually process; the API alone will accept assignments but
   won't send anything without it)
   ```bash
   npm run dev:worker
   ```

That's it — register a user via `POST /api/v1/auth/register` (or through
Swagger UI) to start exploring the API. A [Postman collection](postman/README.md)
is also available if you'd rather not use curl/Swagger UI directly.

## Seed data

```bash
npm run db:seed
```

Wipes and reseeds 2 organizations, 5 users, 4 projects, 13 tasks (mixed
statuses/priorities), assignments, and sample comments — see
`prisma/seed.ts` for the exact data and login credentials.

**This doesn't run automatically.** It only runs when someone explicitly
does `npm run db:seed`, `npx prisma db seed`, or `npx prisma migrate
reset`. Neither `npm run dev` nor `docker compose up` (which runs `prisma
migrate deploy`, not `migrate reset`) touches the seed at all —
`migrate deploy` is intentionally seed-agnostic since it's meant for
production. If you're setting this up to demo or evaluate, run
`npm run db:seed` yourself after migrations, or after any
`docker compose up`.

## Running everything in Docker instead

If you'd rather not run Node locally at all:
```bash
docker compose up --build
```
This starts all four services — `postgres`, `redis`, `api`, `worker` — as
containers, running migrations automatically on startup.

## Useful scripts

| Script | What it does |
|---|---|
| `npm run dev` / `npm run dev:worker` | Run API / worker locally with hot reload |
| `npm run build` | Type-check and compile to `dist/` |
| `npm start` / `npm run start:worker` | Run the compiled API / worker |
| `npm run docs:generate` | Regenerate `docs/openapi.json` and the Postman collection from the current routes |

## Further documentation

- [docs/architecture.md](docs/architecture.md) — components, technologies, data flow
- [docs/database.md](docs/database.md) — schema and foreign-key decisions
- [docs/background-jobs.md](docs/background-jobs.md) — async email notification design (Transactional Outbox, retries, DLQ, rate limiting)
- [postman/README.md](postman/README.md) — API testing collection usage
