const { blockchainQueue } = require("../services/queueService");
const { getContract, getProvider } = require("../config/blockchain");
const Contract = require("../models/Contract");
const logger = require("../config/logger");
const { waitForTransaction } = require("../utils/txConfirmations");
const {
  ContractNotDeployedError,
  existeContrato
} = require("../services/contractHelpers");

blockchainQueue.process("registrar", async (job) => {
  const { contratoId, hashDocumento } = job.data;

  logger.info(`Procesando reintento ${job.attemptsMade + 1} para ${contratoId}`);

  const yaExiste = await existeContrato(contratoId);
  if (yaExiste) {
    logger.info(`Contrato ${contratoId} ya existe en blockchain. Actualizando DB.`);
    await Contract.update(
      { status: "CONFIRMED", confirmedAt: new Date(), lastError: null },
      { where: { contratoId } }
    );
    return { alreadyExists: true };
  }

  const contract = getContract();
  const provider = getProvider();
  const tx = await contract.registrarContrato(contratoId, hashDocumento);
  const receipt = await waitForTransaction(tx, provider);

  await Contract.update(
    {
      status: "CONFIRMED",
      txHash: receipt.hash,
      blockNumber: receipt.blockNumber,
      confirmedAt: new Date(),
      lastError: null
    },
    { where: { contratoId } }
  );

  logger.info(`Reintento exitoso para ${contratoId}: tx ${receipt.hash}`);
  return { txHash: receipt.hash };
});

blockchainQueue.on("failed", async (job, err) => {
  const isConfigError = err instanceof ContractNotDeployedError || err.code === "CONTRACT_NOT_DEPLOYED";

  if (isConfigError) {
    await Contract.update(
      {
        status: "FAILED",
        lastError: err.message,
        retryCount: job.attemptsMade
      },
      { where: { contratoId: job.data.contratoId } }
    );
    logger.error(`Error de configuracion blockchain para ${job.data.contratoId}: ${err.message}`);
    return;
  }

  if (job.attemptsMade >= job.opts.attempts) {
    await Contract.update(
      {
        status: "FAILED",
        lastError: err.message,
        retryCount: job.attemptsMade
      },
      { where: { contratoId: job.data.contratoId } }
    );
    logger.error(`FALLO FINAL contrato ${job.data.contratoId}: ${err.message}`);
  }
});

module.exports = blockchainQueue;
