const { StatusCodes } = require("http-status-codes");
const logger = require("../config/logger");

function errorHandler(err, req, res, next) {
  logger.error(`${err.message}`, {
    stack: err.stack,
    url: req.url,
    method: req.method
  });

  if (err.message?.includes("Pinata") || err.message?.includes("IPFS")) {
    return res.status(StatusCodes.BAD_GATEWAY).json({
      error: "IPFS_ERROR",
      message: "Error al interactuar con IPFS/Pinata",
      detail: err.message
    });
  }

  if (err.code === "CONTRACT_NOT_DEPLOYED" || err.name === "ContractNotDeployedError") {
    return res.status(StatusCodes.SERVICE_UNAVAILABLE).json({
      error: "BLOCKCHAIN_CONFIG_ERROR",
      message: err.message
    });
  }

  if (err.code && err.code.startsWith("CALL_EXCEPTION")) {
    return res.status(StatusCodes.BAD_GATEWAY).json({
      error: "BLOCKCHAIN_ERROR",
      message: "Error al interactuar con la blockchain",
      detail: err.reason || err.message
    });
  }

  if (err.name === "ValidationError" || err.type === "entity.too.large") {
    return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
      error: "VALIDATION_ERROR",
      message: err.message
    });
  }

  if (err.name?.startsWith("Sequelize")) {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      error: "DATABASE_ERROR",
      message: "Error de base de datos"
    });
  }

  return res.status(err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR).json({
    error: "INTERNAL_ERROR",
    message: err.message || "Error interno del servidor"
  });
}

module.exports = errorHandler;
