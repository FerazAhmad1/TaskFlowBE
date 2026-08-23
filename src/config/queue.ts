export const QUEUE_NAMES = {
  email: "email",
  emailDlq: "email-dlq",
} as const;

// Retry policy: 1 initial attempt + 3 retries = 4 total processing attempts.
// BullMQ's exponential backoff (base delay 1000ms) produces waits of 1s, 2s,
// then 4s between the 4 attempts, matching the required delay sequence.
export const EMAIL_JOB_RETRY = {
  attempts: 4,
  backoff: { type: "exponential" as const, delay: 1000 },
};

// Global email send rate limit, enforced by BullMQ's Redis-backed Worker
// limiter — shared across every worker process/instance consuming the
// "email" queue, not an in-memory counter.
export const EMAIL_RATE_LIMIT = {
  max: Number(process.env.EMAIL_RATE_LIMIT_MAX ?? 50),
  duration: Number(process.env.EMAIL_RATE_LIMIT_DURATION_MS ?? 60_000),
};

// How often the Outbox Dispatcher sweeps for EmailJob rows that were
// persisted but never made it to BullMQ (e.g. Redis was down at assignment
// time, or the dispatcher process crashed between add() and markPublished()).
export const OUTBOX_DISPATCH_INTERVAL_MS = Number(process.env.OUTBOX_DISPATCH_INTERVAL_MS ?? 5000);

// Deduplication window for repeated assignment requests (task+assignee).
export const ASSIGNMENT_DEDUP_TTL_SECONDS = Number(process.env.ASSIGNMENT_DEDUP_TTL_SECONDS ?? 5);
