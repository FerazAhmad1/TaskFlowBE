import "dotenv/config";
import app from "./app.js";
import Database from "./database/index.js";
import RedisClient from "./database/redis.js";
import bullmqConnection from "./config/bullmq-connection.js";
import { emailQueue, emailDlqQueue } from "./queues/email.queue.js";
import outboxService from "./services/outbox.service.js";
import { OUTBOX_DISPATCH_INTERVAL_MS } from "./config/queue.js";

const db = Database.getInstance();
const redisClient = RedisClient.getInstance();

let httpServer: ReturnType<typeof app.listen> | undefined;

db.connect()
  .then(() => {
    console.log("Connected to database");
    // Redundant with the poller started in the worker process (see
    // src/workers/email.worker.ts) — as long as either process is up,
    // outbox rows that failed to publish immediately still get swept.
    outboxService.start(OUTBOX_DISPATCH_INTERVAL_MS);
    httpServer = app.listen(3000, () => {
      console.log("Server running on port 3000");
    });
  })
  .catch((error) => {
    console.error("Failed to connect to database", error);
    process.exit(1);
  });

const shutdown = async () => {
  console.log("Server shutting down...");
  outboxService.stop();
  await new Promise<void>((resolve) => (httpServer ? httpServer.close(() => resolve()) : resolve()));
  await db.disconnect();
  await redisClient.disconnect();
  await emailQueue.close();
  await emailDlqQueue.close();
  await bullmqConnection.quit();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
