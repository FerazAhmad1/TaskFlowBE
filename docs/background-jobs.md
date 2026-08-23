# Background Jobs & Email Notifications

Assigning a task to a user sends an email notification. Sending happens
asynchronously, off the request path, using the Transactional Outbox
pattern + BullMQ + Redis + a separate worker process.

## Architecture

```
Client
  |
  | POST /tasks/:id/assign
  v
API (task.service.ts)
  |
  | validate + authorize + dedup check
  v
PostgreSQL transaction
  +-- TaskAssignment row
  +-- EmailJob row (status: pending, publishedAt: null)
  v
COMMIT  --------------------------->  response returned to client
  |
  | best-effort, not awaited
  v
Outbox Dispatcher (outbox.service.ts)
  |
  | queue.add(jobId = EmailJob.id)
  v
BullMQ "email" queue  (Redis)
  |
  v
Worker (email.worker.ts)
  |
  +-- status: active, attempts++
  +-- mock email send
  +-- success -> status: completed
  +-- failure -> BullMQ retries (backoff 1s/2s/4s)
  +-- retries exhausted -> email-dlq queue + status: failed
```

If BullMQ publish fails or Redis is down at commit time, the `EmailJob` row
stays `publishedAt: null`. A periodic sweep (in both the API and worker
processes) finds these rows and republishes them. Nothing is lost between
the transaction commit and the eventual BullMQ publish.

## Why Redis?

Backend for BullMQ (queue storage, retry scheduling, backoff timers, the
global rate limiter) and for the 5-second assignment-dedup lock. Not used
as the source of truth for anything — Postgres is.

## Why BullMQ?

Gives us retry with exponential backoff, per-attempt tracking, a worker
concurrency/rate-limit model, and job lifecycle events (`completed`,
`failed`) without hand-rolling any of it.

## Why Transactional Outbox (not `DB commit -> queue.add()`)?

**Approach A — DB transaction, then `BullMQ.add()`:**

```
BEGIN; INSERT TaskAssignment; COMMIT;
queue.add(...)   // separate step, can fail independently
```

This is a dual write to two independent systems (Postgres, Redis) with no
shared transaction between them. If Postgres commits and the process then
crashes, or Redis is unreachable, before `queue.add()` runs, the assignment
exists but the notification is silently lost — with no record that it was
ever supposed to happen.

**Approach B — Transactional Outbox (what's implemented):**

```
BEGIN;
INSERT TaskAssignment;
INSERT EmailJob (status: pending, publishedAt: null);
COMMIT;
-- later, possibly in a different process --
dispatcher: SELECT ... WHERE publishedAt IS NULL
dispatcher: queue.add(jobId = EmailJob.id) -> UPDATE publishedAt
```

The notification intent is written in the *same* Postgres transaction as
the assignment, so it's atomic with it — one commit, one durability
guarantee, from a single system. Publishing to BullMQ becomes a
best-effort/retryable *side effect* of a row that's already safely on disk,
not a precondition for the API responding successfully. This is what's
implemented (`task.service.ts` `assign()` + `outbox.service.ts`).

**Approach C** wasn't used — nothing about this codebase's scale or
requirements justified anything beyond Postgres + Redis + BullMQ (no
Kafka/event bus; see "Do not over-engineer" in the task spec).

### What "enqueue before returning" means here

The API does not wait for BullMQ or for the email to send. It waits only
for the Postgres transaction (assignment + outbox row) to commit — that's
the durable "enqueue." Publishing to BullMQ is attempted immediately
afterward on a best-effort basis (not awaited), with the periodic sweep as
the reliability backstop if that immediate attempt fails or Redis is
unavailable at that moment.

## Retry policy

**Interpretation used: 3 processing attempts total (1 initial + 3 retries),
i.e. 4 attempts** — chosen over "3 total attempts" because the spec's
required delay sequence (1s, 2s, 4s — three delays) is only produced by
BullMQ's exponential backoff (`delay * 2^(attemptsMade-1)`, base 1000ms)
across 4 attempts; 3 total attempts would only ever produce two delays
(1s, 2s), leaving the required 4s delay unused. Configured in
`src/config/queue.ts` (`EMAIL_JOB_RETRY`).

| Attempt | Preceding delay |
|---|---|
| 1 | — |
| 2 | 1s |
| 3 | 2s |
| 4 | 4s |

After attempt 4 fails, the job is exhausted.

## Dead-letter queue

A second BullMQ queue, `email-dlq`, with no worker consuming it. When
`email.worker.ts`'s `failed` listener sees `job.attemptsMade >=
job.opts.attempts`, it copies the job into `email-dlq` (same job id) and
sets the `EmailJob` row's `status: failed`, `error`, `failedAt`. Jobs are
never silently dropped — they remain inspectable in `email-dlq` and in
Postgres.

## Application job status

Exactly four values (`JobStatus` enum): `pending`, `active`, `completed`,
`failed`. Mapping:

- `pending` — `EmailJob` row created (outbox write), not yet picked up by a
  worker.
- `active` — worker has started processing this attempt (set at the top of
  the processor, on every attempt including retries).
- `completed` — mock send succeeded.
- `failed` — all attempts exhausted; job is in `email-dlq`.

There is no "retrying" status: between attempts the row stays `active`
with `error` holding the latest failure message, since it may still
succeed.

## Deduplication (5-second window)

`SET assignment-lock:{taskId}:{assigneeId} 1 EX 5 NX` (atomic, via ioredis)
is acquired right before the transaction, after validation/authorization
has already passed. If the key already exists (a request for the same
task+assignee landed in the last 5 seconds), the request is rejected with
`409 "A duplicate assignment request is already in progress, please retry
shortly"` **without** touching the database — no second `TaskAssignment`
or `EmailJob` row is created, and no second email is sent.

This returns a 409 rather than a fabricated 200, because the request
that's already in flight might not actually succeed (e.g. it could still
fail authorization or an org-membership check) — silently claiming success
for a request that never ran would be worse than asking the client to
retry.

This is deliberately separate from the *permanent* uniqueness of an
assignment: `TaskAssignment` has a DB-level `@@unique([taskId,
assigneeId])` constraint, so a real duplicate assignment (same pair, any
time apart, not just within 5s) is rejected with a distinct `409 "This
user is already assigned to this task"` — caught from Prisma's `P2002`
error inside the transaction.

If Redis errors while checking the lock, the check fails **open** (proceed
without it, log a warning) — matching the existing fail-open pattern used
elsewhere in this codebase for Redis-backed caching
(`auth.service.ts`). Losing the dedup nicety is preferable to losing the
ability to assign tasks.

## Global rate limit (50 emails/minute)

`new Worker(..., { limiter: { max: 50, duration: 60000 } })`. BullMQ's
`limiter` is enforced via Redis, keyed by queue name, so it is already
global across every worker process/instance consuming the `email` queue —
no custom counter or Lua script needed. Configurable via
`EMAIL_RATE_LIMIT_MAX` / `EMAIL_RATE_LIMIT_DURATION_MS`.

## GET /jobs/:id

Returns `{ id, status, type, taskId, userId, recipient, attempts,
createdAt, startedAt, completedAt, error }`. `subject`/`payload`/
`organizationId`/`maxAttempts`/`publishedAt` are intentionally not
returned. Scoped to the caller's active organization, following the same
convention as `verifyTaskInActiveOrg`: `404` if the job doesn't exist,
`403` if it exists but belongs to a different organization.

## Failure behavior — reference

| Scenario | Behavior |
|---|---|
| Redis unavailable at assignment time | Transaction still commits (Postgres is unaffected); `EmailJob.publishedAt` stays `null`; the periodic sweep republishes once Redis recovers. Assignment is never lost. |
| Worker crashes mid-processing | BullMQ's stalled-job detection re-queues the job for another attempt (governed by BullMQ's `maxStalledCount`, default 1) — no custom code needed. |
| Worker sends the (mock) email but crashes before `markCompleted` runs | At-least-once, not exactly-once: the job is later retried/redelivered and the mock email "sends" again. This is a known, deliberate limitation — a real provider would need idempotency (e.g. an idempotency key or provider-side dedup) to get exactly-once delivery; out of scope here since email sending is mocked. |
| Dispatcher publishes the same outbox row twice | Safe no-op: BullMQ's `jobId = EmailJob.id` makes `queue.add()` idempotent, and `markPublished()` is a conditional `UPDATE ... WHERE publishedAt IS NULL`. |
| Dispatcher crashes between `queue.add()` succeeding and `markPublished()` running | The row still looks unpublished (`publishedAt: null`), so the next sweep retries `publish()` — safe because of the same jobId idempotency, not a duplicate. |
| API process crashes after commit but before the best-effort publish attempt | No different from "Redis unavailable" above — the row is durable, the sweep (running in the worker process too) picks it up. |
| Two users/requests assign the same task simultaneously | The org-membership check and the `TaskAssignment` unique constraint apply per (task, assignee) pair, so different assignees succeed independently; the same assignee racing itself is handled by the dedup lock and/or the unique constraint. |
| Multiple workers processing concurrently | BullMQ's per-job locking ensures a given job is claimed by exactly one worker at a time; horizontal worker scaling is safe without extra code. |

**Not claimed:** exactly-once email delivery. What's guaranteed is a
durable notification intent, at-least-once job delivery, idempotent job
*publishing*, and safe retry behavior. Exactly-once send would require
provider-level idempotency (real email providers typically support this
via a client-supplied idempotency/message key) — moot here since sending
is mocked, but worth stating so this isn't misrepresented as a stronger
guarantee than it is.

## Running it

```bash
# API
npm run dev            # local dev
npm run build && npm start   # production-style

# Worker (separate process, no HTTP server)
npm run dev:worker
npm run build && npm run start:worker

# Everything, containerized
docker compose up
```

`docker compose up` starts `postgres`, `redis`, `api`, and `worker` as four
separate services/containers; `api` and `worker` share one image, differing
only by their compose `command`. Both run `prisma migrate deploy` on start
(idempotent/advisory-locked, safe to run from both).

Force a failure locally to see retry → backoff → DLQ:

```bash
MOCK_EMAIL_FAILURE_RATE=1 npm run dev:worker
```

## Known limitations

- Mock email sending only (a `console.log`), as specified — no real
  provider integration.
- At-least-once delivery, not exactly-once (see table above).
- The outbox poller interval (`OUTBOX_DISPATCH_INTERVAL_MS`, default 5s)
  is the upper bound on how long a row can sit unpublished after a missed
  immediate-publish attempt before it's retried.
