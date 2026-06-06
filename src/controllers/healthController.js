const { sequelize } = require("../config/database");
const { redis } = require("../config/redis");
const { getProvider } = require("../config/blockchain");
const { StatusCodes } = require("http-status-codes");

async function healthCheck(req, res) {
  const checks = {
    service: process.env.SERVICE_NAME || "blockchain-service",
    timestamp: new Date().toISOString(),
    status: "ok",
    components: {}
  };

  try {
    await sequelize.authenticate();
    checks.components.database = { status: "ok" };
  } catch {
    checks.components.database = { status: "error" };
    checks.status = "degraded";
  }

  try {
    await redis.ping();
    checks.components.cache = { status: "ok" };
  } catch {
    checks.components.cache = { status: "degraded", note: "Cache no disponible" };
  }

  try {
    const block = await getProvider().getBlockNumber();
    checks.components.blockchain = { status: "ok", latestBlock: block };
  } catch {
    checks.components.blockchain = { status: "degraded", note: "RPC no responde" };
    checks.status = "degraded";
  }

  const httpStatus =
    checks.status === "ok" ? StatusCodes.OK : StatusCodes.SERVICE_UNAVAILABLE;

  return res.status(httpStatus).json(checks);
}

module.exports = { healthCheck };
