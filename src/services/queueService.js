const Bull = require("bull");

const blockchainQueue = new Bull("blockchain-retry", {
  redis: {
    host: process.env.REDIS_HOST,
    port: parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined
  },
  defaultJobOptions: {
    attempts: 5,
    backoff: {
      type: "exponential",
      delay: 5000
    },
    removeOnComplete: 100,
    removeOnFail: 50
  }
});

blockchainQueue.on("completed", (job) => {
  console.log(`Job ${job.id} completado: contrato ${job.data.contratoId}`);
});

blockchainQueue.on("failed", (job, err) => {
  console.error(`Job ${job.id} fallo (intento ${job.attemptsMade}): ${err.message}`);
});

async function encolarRegistro(data) {
  const job = await blockchainQueue.add("registrar", data, {
    priority: 1
  });
  return job.id;
}

module.exports = { blockchainQueue, encolarRegistro };
