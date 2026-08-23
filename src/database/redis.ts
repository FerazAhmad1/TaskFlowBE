import Redis from "ioredis";

class RedisClient {
  private static instance: RedisClient;
  public readonly client: Redis;

  private constructor() {
    const url = process.env.REDIS_URL;
    if (!url) {
      throw new Error("REDIS_URL environment variable is not set");
    }

    this.client = new Redis(url);
    this.client.on("connect", () => console.log("Connected to Redis"));
    this.client.on("error", (err) => console.error("Redis client error", err));
  }

  public static getInstance(): RedisClient {
    if (!RedisClient.instance) {
      RedisClient.instance = new RedisClient();
    }
    return RedisClient.instance;
  }

  public async disconnect(): Promise<void> {
    await this.client.quit();
  }
}

export default RedisClient;
export const redis = RedisClient.getInstance().client;
