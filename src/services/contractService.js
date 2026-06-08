class AppError extends Error {
  constructor(message, code, httpStatus = 500) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

function assertAuthenticated(context) {
  if (!context.user) {
    throw new AppError("Token de autorizacion requerido", "UNAUTHORIZED", 401);
  }
}

function assertUuid(value, fieldName) {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(value)) {
    throw new AppError(`${fieldName} debe ser un UUID valido`, "VALIDATION_ERROR", 400);
  }
}

function mapContract(record, extras = {}) {
  const ipfsSvc = require("./ipfsService");
  const downloadUrl = record.ipfsUrl || ipfsSvc.getPublicUrl(record.ipfsCid);

  return {
    id: record.id,
    contratoId: record.contratoId,
    hashDocumento: record.hashDocumento,
    ipfsCid: record.ipfsCid,
    ipfsUrl: record.ipfsUrl,
    downloadUrl,
    txHash: record.txHash,
    blockNumber: record.blockNumber,
    status: record.status,
    retryCount: record.retryCount ?? 0,
    clienteId: record.clienteId,
    vehiculoId: record.vehiculoId,
    reservaId: record.reservaId,
    confirmedAt: record.confirmedAt,
    lastVerifiedAt: record.lastVerifiedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ...extras
  };
}

async function registerContract({ contratoId, clienteId, vehiculoId, reservaId, pdfBuffer }) {
  const { hashBuffer } = require("./hashService");
  const blockchainSvc = require("./blockchainService");
  const ipfsSvc = require("./ipfsService");
  const { encolarRegistro } = require("./queueService");
  const Contract = require("../models/Contract");
  const { sequelize } = require("../config/database");
  const logger = require("../config/logger");

  assertUuid(contratoId, "contratoId");

  if (!pdfBuffer?.length) {
    throw new AppError("Archivo PDF requerido", "VALIDATION_ERROR", 400);
  }

  const t = await sequelize.transaction();
  try {
    const existing = await Contract.findOne({ where: { contratoId }, transaction: t });
    if (existing) {
      throw new AppError("Este contrato ya fue registrado", "ALREADY_EXISTS", 409);
    }

    const hashDocumento = hashBuffer(pdfBuffer);
    const { cid: ipfsCid, url: ipfsUrl } = await ipfsSvc.uploadContract(pdfBuffer, contratoId);
    logger.info(`PDF subido a IPFS: ${ipfsCid}`);

    const record = await Contract.create(
      {
        contratoId,
        hashDocumento,
        ipfsCid,
        ipfsUrl,
        clienteId,
        vehiculoId,
        reservaId,
        status: "PENDING_BLOCKCHAIN"
      },
      { transaction: t }
    );

    await t.commit();

    const bcResult = await blockchainSvc.registrarContrato(contratoId, hashDocumento);
    let status = "PENDING_BLOCKCHAIN";

    if (bcResult.success) {
      await Contract.update(
        {
          status: "CONFIRMED",
          txHash: bcResult.txHash,
          blockNumber: bcResult.blockNumber,
          confirmedAt: new Date()
        },
        { where: { contratoId } }
      );
      status = "CONFIRMED";
      logger.info(`Contrato ${contratoId} confirmado en blockchain: ${bcResult.txHash}`);
    } else {
      await encolarRegistro({ contratoId, hashDocumento, dbId: record.id });
      logger.warn(`Contrato ${contratoId} encolado para reintento`);
    }

    const updated = await Contract.findOne({ where: { contratoId } });

    return {
      message: "Contrato registrado exitosamente",
      contract: mapContract(updated)
    };
  } catch (err) {
    await t.rollback().catch(() => {});
    throw err;
  }
}

async function getContract(contratoId, includeBlockchain = false) {
  const blockchainSvc = require("./blockchainService");
  const Contract = require("../models/Contract");

  assertUuid(contratoId, "contratoId");

  const record = await Contract.findOne({ where: { contratoId } });
  if (!record) {
    throw new AppError("Contrato no encontrado", "NOT_FOUND", 404);
  }

  const extras = {};
  if (includeBlockchain && record.status === "CONFIRMED") {
    try {
      extras.blockchain = await blockchainSvc.obtenerRegistroBlockchain(contratoId);
    } catch {
      extras.blockchain = { error: "No disponible temporalmente" };
    }
  }

  return mapContract(record, extras);
}

async function listContracts({ status, clienteId, reservaId, page = 1, limit = 10 }) {
  const Contract = require("../models/Contract");

  const where = {};
  if (status) where.status = status;
  if (clienteId) where.clienteId = clienteId;
  if (reservaId) where.reservaId = reservaId;

  const safeLimit = Math.min(Math.max(parseInt(limit) || 10, 1), 100);
  const safePage = Math.max(parseInt(page) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const { count, rows } = await Contract.findAndCountAll({
    where,
    limit: safeLimit,
    offset,
    order: [["createdAt", "DESC"]],
    attributes: { exclude: ["lastError"] }
  });

  return {
    nodes: rows.map((row) => mapContract(row)),
    pagination: {
      total: count,
      page: safePage,
      limit: safeLimit,
      totalPages: Math.ceil(count / safeLimit)
    }
  };
}

async function getPendingContracts() {
  const Contract = require("../models/Contract");

  const pending = await Contract.findAll({
    where: { status: ["PENDING_BLOCKCHAIN", "FAILED"] },
    order: [["createdAt", "ASC"]]
  });

  return pending.map((row) => mapContract(row));
}

async function verifyContract(contratoId, recalculate = false) {
  const { hashBuffer } = require("./hashService");
  const blockchainSvc = require("./blockchainService");
  const ipfsSvc = require("./ipfsService");
  const Contract = require("../models/Contract");

  assertUuid(contratoId, "contratoId");

  const record = await Contract.findOne({ where: { contratoId } });
  if (!record) {
    throw new AppError("Contrato no encontrado en el sistema", "NOT_FOUND", 404);
  }

  let hashToVerify = record.hashDocumento;

  if (recalculate) {
    const pdfBuffer = await ipfsSvc.downloadContract(record.ipfsCid);
    hashToVerify = hashBuffer(pdfBuffer);
  }

  const verifyResult = await blockchainSvc.verificarContrato(contratoId, hashToVerify);

  await Contract.update(
    {
      lastVerifiedAt: new Date(),
      status: verifyResult.valido ? "VERIFIED_OK" : "VERIFIED_TAMPERED"
    },
    { where: { contratoId } }
  );

  return {
    message: verifyResult.valido
      ? "Documento integro — no ha sido modificado"
      : "Documento alterado — el hash no coincide",
    contratoId,
    integro: verifyResult.valido,
    fuente: verifyResult.fuente,
    hashDocumento: hashToVerify,
    txHash: record.txHash,
    registradoEn: record.confirmedAt,
    verificadoEn: new Date()
  };
}

module.exports = {
  AppError,
  assertAuthenticated,
  registerContract,
  getContract,
  listContracts,
  getPendingContracts,
  verifyContract,
  mapContract
};
