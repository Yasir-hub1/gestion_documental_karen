const Redis = require("ioredis");

const redis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  retryStrategy: (times) => Math.min(times * 500, 5000),
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true
});

redis.on("connect", () => console.log("Redis conectado"));
redis.on("error", (err) => console.error("Redis error:", err.message));
redis.on("reconnecting", () => console.warn("Redis reconectando..."));

async function connectRedis() {
  try {
    await redis.connect();
  } catch (err) {
    console.error("Redis no disponible (el servicio seguira sin cache):", err.message);
  }
}

module.exports = { redis, connectRedis };
