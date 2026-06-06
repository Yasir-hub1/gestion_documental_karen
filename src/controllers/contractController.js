const multer = require("multer");
const { StatusCodes } = require("http-status-codes");
const { hashBuffer } = require("../services/hashService");
const blockchainSvc = require("../services/blockchainService");
const ipfsSvc = require("../services/ipfsService");
const { encolarRegistro } = require("../services/queueService");
const Contract = require("../models/Contract");
const { sequelize } = require("../config/database");
const logger = require("../config/logger");
const { validate, registerRules } = require("../middlewares/validator");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      return cb(new Error("Solo se permiten archivos PDF"));
    }
    cb(null, true);
  }
});

const registerContract = [
  upload.single("pdf"),
  ...registerRules,
  validate,
  async (req, res, next) => {
    const t = await sequelize.transaction();
    try {
      const { contratoId, vehiculoId, reservaId } = req.body;
      const clienteId = req.body.clienteId || req.body.clientId;

      if (!req.file) {
        await t.rollback();
        return res.status(StatusCodes.BAD_REQUEST).json({
          error: "VALIDATION_ERROR",
          message: "Archivo PDF requerido"
        });
      }

      const pdfBuffer = req.file.buffer;

      const existing = await Contract.findOne({ where: { contratoId }, transaction: t });
      if (existing) {
        await t.rollback();
        return res.status(StatusCodes.CONFLICT).json({
          error: "ALREADY_EXISTS",
          message: "Este contrato ya fue registrado",
          data: { contratoId, status: existing.status }
        });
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

        logger.info(`Contrato ${contratoId} confirmado en blockchain: ${bcResult.txHash}`);
      } else {
        await encolarRegistro({ contratoId, hashDocumento, dbId: record.id });
        logger.warn(`Contrato ${contratoId} encolado para reintento`);
      }

      return res.status(StatusCodes.CREATED).json({
        message: "Contrato registrado exitosamente",
        data: {
          contratoId,
          hashDocumento,
          ipfsCid,
          ipfsUrl,
          downloadUrl: ipfsUrl,
          txHash: bcResult.txHash || null,
          blockNumber: bcResult.blockNumber || null,
          status: bcResult.success ? "CONFIRMED" : "PENDING_BLOCKCHAIN"
        }
      });
    } catch (err) {
      await t.rollback().catch(() => {});
      next(err);
    }
  }
];

async function verifyContract(req, res, next) {
  try {
    const { contratoId } = req.params;
    const { recalculate } = req.query;

    const record = await Contract.findOne({ where: { contratoId } });
    if (!record) {
      return res.status(StatusCodes.NOT_FOUND).json({
        error: "NOT_FOUND",
        message: "Contrato no encontrado en el sistema"
      });
    }

    let hashToVerify = record.hashDocumento;

    if (recalculate === "true") {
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

    const status = verifyResult.valido ? StatusCodes.OK : StatusCodes.CONFLICT;

    return res.status(status).json({
      message: verifyResult.valido
        ? "Documento integro — no ha sido modificado"
        : "Documento alterado — el hash no coincide",
      data: {
        contratoId,
        integro: verifyResult.valido,
        fuente: verifyResult.fuente,
        hashDocumento: hashToVerify,
        txHash: record.txHash,
        registradoEn: record.confirmedAt,
        verificadoEn: new Date().toISOString()
      }
    });
  } catch (err) {
    next(err);
  }
}

async function getContract(req, res, next) {
  try {
    const { contratoId } = req.params;
    const { includeBlockchain } = req.query;

    const record = await Contract.findOne({ where: { contratoId } });
    if (!record) {
      return res.status(StatusCodes.NOT_FOUND).json({
        error: "NOT_FOUND",
        message: "Contrato no encontrado"
      });
    }

    const downloadUrl = record.ipfsUrl || ipfsSvc.getPublicUrl(record.ipfsCid);

    const response = {
      contratoId: record.contratoId,
      hashDocumento: record.hashDocumento,
      ipfsCid: record.ipfsCid,
      ipfsUrl: downloadUrl,
      status: record.status,
      txHash: record.txHash,
      blockNumber: record.blockNumber,
      clienteId: record.clienteId,
      vehiculoId: record.vehiculoId,
      reservaId: record.reservaId,
      downloadUrl,
      registradoEn: record.confirmedAt,
      creadoEn: record.createdAt
    };

    if (includeBlockchain === "true" && record.status === "CONFIRMED") {
      try {
        response.blockchain = await blockchainSvc.obtenerRegistroBlockchain(contratoId);
      } catch {
        response.blockchain = { error: "No disponible temporalmente" };
      }
    }

    return res.status(StatusCodes.OK).json({ data: response });
  } catch (err) {
    next(err);
  }
}

async function listContracts(req, res, next) {
  try {
    const { status, clienteId, reservaId, page = 1, limit = 10 } = req.query;

    const where = {};
    if (status) where.status = status;
    if (clienteId) where.clienteId = clienteId;
    if (reservaId) where.reservaId = reservaId;

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows } = await Contract.findAndCountAll({
      where,
      limit: parseInt(limit),
      offset,
      order: [["createdAt", "DESC"]],
      attributes: { exclude: ["lastError"] }
    });

    return res.status(StatusCodes.OK).json({
      data: rows,
      pagination: {
        total: count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(count / parseInt(limit))
      }
    });
  } catch (err) {
    next(err);
  }
}

async function getPendingContracts(req, res, next) {
  try {
    const pending = await Contract.findAll({
      where: { status: ["PENDING_BLOCKCHAIN", "FAILED"] },
      order: [["createdAt", "ASC"]]
    });

    return res.status(StatusCodes.OK).json({
      data: pending,
      total: pending.length
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  registerContract,
  verifyContract,
  getContract,
  listContracts,
  getPendingContracts
};
