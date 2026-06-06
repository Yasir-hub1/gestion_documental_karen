const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const Contract = sequelize.define(
  "Contract",
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true
    },
    contratoId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      unique: true,
      field: "contrato_id"
    },
    hashDocumento: {
      type: DataTypes.STRING(64),
      allowNull: false,
      field: "hash_documento"
    },
    ipfsCid: {
      type: DataTypes.STRING(100),
      allowNull: false,
      field: "ipfs_cid"
    },
    ipfsUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "ipfs_url"
    },
    txHash: {
      type: DataTypes.STRING(66),
      allowNull: true,
      field: "tx_hash"
    },
    blockNumber: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: "block_number"
    },
    status: {
      type: DataTypes.ENUM(
        "PENDING_BLOCKCHAIN",
        "CONFIRMED",
        "FAILED",
        "VERIFIED_OK",
        "VERIFIED_TAMPERED"
      ),
      defaultValue: "PENDING_BLOCKCHAIN",
      allowNull: false
    },
    retryCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      field: "retry_count"
    },
    lastError: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: "last_error"
    },
    clienteId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      field: "cliente_id"
    },
    vehiculoId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      field: "vehiculo_id"
    },
    reservaId: {
      type: DataTypes.STRING(100),
      allowNull: false,
      field: "reserva_id"
    },
    confirmedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "confirmed_at"
    },
    lastVerifiedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: "last_verified_at"
    }
  },
  {
    tableName: "contracts",
    underscored: true,
    timestamps: true,
    indexes: [
      { fields: ["contrato_id"] },
      { fields: ["status"] },
      { fields: ["reserva_id"] },
      { fields: ["cliente_id"] }
    ]
  }
);

module.exports = Contract;
