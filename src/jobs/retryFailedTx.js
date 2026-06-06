const { blockchainQueue } = require("../services/queueService");
const { getContract } = require("../config/blockchain");
const Contract = require("../models/Contract");
const logger = require("../config/logger");

const CONFIRMATIONS = parseInt(process.env.TX_CONFIRMATIONS) || 2;

blockchainQueue.process("registrar", async (job) => {
  const { contratoId, hashDocumento } = job.data;

  logger.info(`Procesando reintento ${job.attemptsMade + 1} para ${contratoId}`);

  const contract = getContract();

  const yaExiste = await contract.existeContrato(contratoId);
  if (yaExiste) {
    logger.info(`Contrato ${contratoId} ya existe en blockchain. Actualizando DB.`);
    await Contract.update(
      { status: "CONFIRMED", confirmedAt: new Date() },
      { where: { contratoId } }
    );
    return { alreadyExists: true };
  }

  const tx = await contract.registrarContrato(contratoId, hashDocumento);
  const receipt = await tx.wait(CONFIRMATIONS);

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
