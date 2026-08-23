import Redis from "ioredis";

const url = process.env.REDIS_URL;
if (!url) {
  throw new Error("REDIS_URL environment variable is not set");
}

// BullMQ requires a dedicated connection with maxRetriesPerRequest: null —
// it manages its own retry/blocking semantics and will throw at startup if
// this isn't set. This is intentionally separate from the general-purpose
// `redis` client in src/database/redis.ts, which is used for caching and
// the assignment-deduplication lock.
const bullmqConnection = new Redis(url, { maxRetriesPerRequest: null });

bullmqConnection.on("error", (err) => console.error("BullMQ Redis connection error", err));

export default bullmqConnection;
