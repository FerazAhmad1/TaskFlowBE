# Architecture

## Overview

TaskFlow is a multi-tenant task-management API: organizations contain
projects, projects contain tasks, and tasks are assigned to organization
members. Assigning a task triggers an asynchronous email notification,
processed by a separate background worker rather than the request path.

The system is a monolith split into two runtime processes — an HTTP API
and a queue worker — sharing one PostgreSQL database and one Redis
instance, rather than separate services communicating over the network.

## System diagram

```
                         ┌─────────────┐
                         │   Client    │
                         └──────┬──────┘
                                │ HTTP (JSON)
                                v
                     ┌─────────────────────┐
                     │   API (Express)     │
                     │   port 3000         │
                     └──────┬───────┬──────┘
                            │       │
              reads/writes  │       │  publish jobs,
                            │       │  dedup lock
                            v       v
                  ┌──────────────┐ ┌──────────────┐
                  │  PostgreSQL  │ │    Redis     │
                  │ (source of   │ │ (BullMQ      │
                  │  truth)      │ │  transport,  │
                  │              │ │  dedup lock, │
                  │              │ │  cache)      │
                  └──────┬───────┘ └──────┬───────┘
                         ^                │
                         │                v
                         │      ┌──────────────────┐
                         └──────┤  Worker           │
                                │  (BullMQ Worker,   │
                                │  no HTTP server)   │
                                └────────┬───────────┘
                                         │
                                         v
                                  (mock) email send
```

API and Worker are independent processes (separate `npm` scripts, separate
Docker containers) that never call each other directly — they only
coordinate through PostgreSQL (the durable outbox) and Redis/BullMQ (the
queue). Either can be stopped, restarted, or scaled without touching the
other.

## Components

| Component                                  | Role                                                                                                                                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **API** (`src/server.ts`)                  | Express HTTP server. Auth, CRUD for organizations/projects/tasks, task assignment, job-status lookup, OpenAPI/Swagger UI.                                                                              |
| **Worker** (`src/workers/email.worker.ts`) | Standalone process, no HTTP server. Consumes the `email` BullMQ queue, sends (mock) notification emails, updates job status in Postgres.                                                               |
| **PostgreSQL**                             | Source of truth for everything: users, organizations, projects, tasks, assignments, and the notification outbox (`EmailJob`).                                                                          |
| **Redis**                                  | Transport for BullMQ (queue storage, retry/backoff scheduling, global rate limiting), the assignment-deduplication lock, and an existing auth cache — never the source of truth for application state. |
| **BullMQ** (`email`, `email-dlq` queues)   | Background job processing: retries with exponential backoff, per-worker concurrency, rate limiting, dead-letter handling.                                                                              |

## Technology stack

| Layer                   | Technology                                                        |
| ----------------------- | ----------------------------------------------------------------- |
| Language                | TypeScript (strict), Node.js                                      |
| HTTP framework          | Express 5                                                         |
| Database                | PostgreSQL 17                                                     |
| ORM                     | Prisma 7 (`@prisma/client` + `@prisma/adapter-pg` driver adapter) |
| Queue / background jobs | BullMQ + Redis (ioredis)                                          |
| Validation              | Zod (request body/query schemas)                                  |
| Auth                    | JWT (access + refresh tokens), bcrypt password hashing            |
| API docs                | `swagger-jsdoc` + `swagger-ui-express` (OpenAPI 3.0.3)            |
| API testing collection  | Generated from the OpenAPI spec via `openapi-to-postmanv2`        |
| Containerization        | Docker, Docker Compose                                            |

## Application layering (API process)

```
Route (src/routes/*.ts)
   -> auth / validation middleware
   -> Controller (src/controllers/*.ts)         thin: parse req, call service, shape response
        -> Service (src/services/*.ts)          business rules, authorization, orchestration
             -> Repository (src/repositories/*.ts)   Prisma queries only
                  -> Prisma Client -> PostgreSQL
```

Each resource (auth, projects, tasks, jobs) follows this same route →
controller → service → repository chain. Cross-cutting concerns —
authentication (`src/middlewares/authenticate.ts`), request validation
(`src/middlewares/validate.ts`), error handling
(`src/middlewares/error-handler.ts`) — are middleware, not duplicated per
route.

## Data flow

### 1. Authentication

`POST /auth/register` / `/login` → `AuthService` hashes/verifies the
password (bcrypt), issues a JWT access + refresh token pair. The access
token's payload carries the user id and an "active organization" id. Every
subsequent request goes through `authenticate` middleware, which verifies
the JWT, loads the user, and rejects tokens issued before the user's last
password change or logout — Postgres is checked on every request, not just
the JWT signature.

### 2. Core resource CRUD (organizations, projects, tasks)

Standard REST flow: route → auth/validation middleware → controller →
service (authorization + business rules, e.g. "only an org admin can
delete a project") → repository (Prisma) → PostgreSQL. All resources are
scoped to the caller's active organization at the service layer.

### 3. Task assignment → asynchronous email notification

```
POST /tasks/:id/assign
  -> dedup check (Redis, 5s window)
  -> ONE Postgres transaction: TaskAssignment row + EmailJob (outbox) row
  -> response returned                        <- API does not wait here
  -> best-effort publish to BullMQ (fire-and-forget)
  -> [Worker] picks up job -> mock email send -> EmailJob.status updated
```

This is the one place in the system that doesn't follow the plain
CRUD pattern — it uses the Transactional Outbox pattern specifically so
that the notification's durability doesn't depend on Redis being
reachable at request time. Full rationale, retry/backoff/DLQ behavior,
and failure-mode handling are in [background-jobs.md](background-jobs.md)
— not duplicated here.

### 4. API documentation

`src/routes/*.ts` JSDoc (`@openapi` blocks) → `swagger-jsdoc` builds the
spec in-memory (served live at `/api-docs`) and via
`scripts/generate-openapi.ts` to a static `docs/openapi.json` →
`openapi-to-postmanv2` converts that into `postman/taskflow.postman_collection.json`
→ `scripts/postprocess-postman.ts` wires request chaining (auth token
capture, id propagation) on top. One direction of data flow, spec to
collection — the Postman collection is never hand-edited, so it can't
drift from the routes. Details in [postman/README.md](../postman/README.md).

## Deployment

`docker-compose.yml` defines four services on one Docker network:

| Service    | Image / build                          | Notes                                                                 |
| ---------- | -------------------------------------- | --------------------------------------------------------------------- |
| `postgres` | `postgres:17`                          | Host port configurable via `POSTGRES_HOST_PORT` (default `5432`)      |
| `redis`    | `redis:7-alpine`                       |                                                                       |
| `api`      | built from `Dockerfile`                | Runs `prisma migrate deploy` then `node dist/server.js`               |
| `worker`   | same image as `api`, different command | Runs `prisma migrate deploy` then `node dist/workers/email.worker.js` |

`api` and `worker` share one Docker image (`Dockerfile`) and differ only by
their `command:` in `docker-compose.yml` — one build, two run modes.
Container-to-container traffic uses Docker service names (`postgres`,
`redis`), never `localhost`.

## Related documents

- [database.md](database.md) — schema and foreign-key/cascade decisions
- [background-jobs.md](background-jobs.md) — Transactional Outbox, BullMQ retry/DLQ, consistency strategy, failure-mode reference
- [postman/README.md](../postman/README.md) — API docs/collection generation and usage
