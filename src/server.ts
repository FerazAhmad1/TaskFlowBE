import "dotenv/config";
import app from "./app.js";
import Database from "./database/index.js";
import RedisClient from "./database/redis.js";

const db = Database.getInstance();
const redisClient = RedisClient.getInstance();

db.connect()
  .then(() => {
    console.log("Connected to database");
    app.listen(3000, () => {
      console.log("Server running on port 3000");
    });
  })
  .catch((error) => {
    console.error("Failed to connect to database", error);
    process.exit(1);
  });

const shutdown = async () => {
  await db.disconnect();
  await redisClient.disconnect();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
