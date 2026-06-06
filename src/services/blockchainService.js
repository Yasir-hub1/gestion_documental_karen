const { getContract, getProvider } = require("../config/blockchain");
const { createBlockchainBreaker } = require("./circuitBreaker");
const { redis } = require("../config/redis");
const Contract = require("../models/Contract");
const logger = require("../config/logger");
const { waitForTransaction } = require("../utils/txConfirmations");
const {
  existeContrato,
  verificarContratoOnChain,
  obtenerRegistroOnChain
} = require("./contractHelpers");

const CACHE_TTL = parseInt(process.env.CACHE_TTL_SECONDS) || 3600;

async function _registrarEnBlockchain(contratoId, hashDocumento) {
  const contract = getContract();
  const provider = getProvider();
  const tx = await contract.registrarContrato(contratoId, hashDocumento);

  logger.info(`Tx enviada: ${tx.hash}`);

  const receipt = await waitForTransaction(tx, provider);

  return {
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed.toString()
  };
}

const blockchainBreaker = createBlockchainBreaker(_registrarEnBlockchain);

blockchainBreaker.fallback((contratoId) => ({
  fallback: true,
  contratoId,
  message: "Blockchain no disponible, se reintentara"
}));

async function registrarContrato(contratoId, hashDocumento) {
  const result = await blockchainBreaker.fire(contratoId, hashDocumento);

  if (result?.fallback) {
    logger.warn(`Fallback activado para ${contratoId}. Se reintentara.`);
    return { success: false, fallback: true, ...result };
  }

  await cacheHash(contratoId, hashDocumento);

  return { success: true, ...result };
}

async function verificarContrato(contratoId, hashDocumento) {
  const cached = await getCachedHash(contratoId);
  if (cached) {
    logger.info(`Verificacion desde cache: ${contratoId}`);
    return {
      valido: cached === hashDocumento,
      fuente: "cache",
      contratoId
    };
  }

  const registro = await Contract.findOne({ where: { contratoId } });
  if (registro?.status === "CONFIRMED") {
    const valido = registro.hashDocumento === hashDocumento;
    await cacheHash(contratoId, registro.hashDocumento);
    return { valido, fuente: "database", contratoId };
  }

  const onChainExists = await existeContrato(contratoId);
  if (!onChainExists) {
    return { valido: false, fuente: "blockchain", contratoId, error: "No registrado" };
  }

  const esValido = await verificarContratoOnChain(contratoId, hashDocumento);
  await cacheHash(contratoId, hashDocumento);

  return { valido: esValido, fuente: "blockchain", contratoId };
}

async function obtenerRegistroBlockchain(contratoId) {
  const { getProvider } = require("../config/blockchain");
  const [hashDocumento, timestamp, registradoPor] = await obtenerRegistroOnChain(contratoId);
  return {
    contratoId,
    hashDocumento,
    timestamp: new Date(Number(timestamp) * 1000).toISOString(),
    registradoPor,
    red: (await getProvider().getNetwork()).name
  };
}

async function cacheHash(contratoId, hash) {
  try {
    await redis.setex(`contract:hash:${contratoId}`, CACHE_TTL, hash);
  } catch {
    /* Redis puede estar caido, no es critico */
  }
}

async function getCachedHash(contratoId) {
  try {
    return await redis.get(`contract:hash:${contratoId}`);
  } catch {
    return null;
  }
}

module.exports = { registrarContrato, verificarContrato, obtenerRegistroBlockchain };
