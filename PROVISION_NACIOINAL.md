# Microservicio Blockchain — Sistema Rent a Car
## Guía Completa de Implementación

---

## ÍNDICE
1. [Arquitectura General](#arquitectura)
2. [Estructura de Archivos](#estructura)
3. [Dependencias e Instalación](#dependencias)
4. [Contrato Inteligente (Solidity)](#contrato)
5. [Configuración del Proyecto](#configuracion)
6. [Código Fuente Completo](#codigo)
7. [Endpoints de la API](#endpoints)
8. [Resiliencia y Consistencia de Datos](#resiliencia)
9. [Docker y Despliegue](#docker)
10. [Pruebas](#pruebas)
11. [Flujo Completo del Sistema](#flujo)

---

## 1. ARQUITECTURA GENERAL

```
┌─────────────────────────────────────────────────────────────┐
│                    API GATEWAY / n8n                        │
└──────────────────────────┬──────────────────────────────────┘
                           │
        ┌──────────────────▼──────────────────┐
        │     MICROSERVICIO BLOCKCHAIN         │
        │         (Node.js + Express)          │
        │  Puerto: 3005                        │
        └───┬──────────────┬──────────────┬───┘
            │              │              │
    ┌───────▼──┐   ┌───────▼───┐   ┌─────▼──────┐
    │ Ethereum │   │ PostgreSQL │   │ Amazon S3  │
    │ Sepolia  │   │  (Estado)  │   │  (PDFs)    │
    │ Testnet  │   │            │   │            │
    └──────────┘   └───────────┘   └────────────┘
            │
    ┌───────▼──────────┐
    │   Redis (Cache)  │
    │  Circuit Breaker │
    └──────────────────┘
```

### Responsabilidades del microservicio:
- Registrar hash SHA-256 de contratos en Ethereum
- Verificar integridad de documentos
- Almacenar PDFs firmados en S3
- Mantener estado local en PostgreSQL (consistencia eventual)
- Exponer API REST consumida por el microservicio de Gestión Documental

---

## 2. ESTRUCTURA DE ARCHIVOS

```
blockchain-service/
│
├── contracts/                          # Contratos Solidity
│   └── ContratoAlquiler.sol
│
├── scripts/                            # Scripts Hardhat
│   ├── deploy.js
│   └── verify.js
│
├── src/
│   ├── config/
│   │   ├── database.js                 # Conexión PostgreSQL
│   │   ├── blockchain.js               # Conexión Ethereum
│   │   ├── redis.js                    # Cache y Circuit Breaker
│   │   ├── s3.js                       # Conexión AWS S3
│   │   └── env.js                      # Validación de variables de entorno
│   │
│   ├── controllers/
│   │   ├── contractController.js       # Lógica de endpoints
│   │   └── healthController.js         # Health checks
│   │
│   ├── middlewares/
│   │   ├── auth.js                     # Verificación JWT inter-servicio
│   │   ├── errorHandler.js             # Manejo global de errores
│   │   ├── rateLimiter.js              # Rate limiting
│   │   └── validator.js                # Validación de inputs
│   │
│   ├── models/
│   │   └── Contract.js                 # Modelo PostgreSQL (Sequelize)
│   │
│   ├── services/
│   │   ├── blockchainService.js        # Lógica blockchain con resiliencia
│   │   ├── hashService.js              # Generación de hashes
│   │   ├── s3Service.js                # Upload/download S3
│   │   ├── queueService.js             # Cola de reintentos (Bull)
│   │   └── circuitBreaker.js           # Patrón Circuit Breaker
│   │
│   ├── routes/
│   │   └── contractRoutes.js
│   │
│   ├── jobs/
│   │   └── retryFailedTx.js            # Worker de reintentos
│   │
│   └── app.js                          # Express app
│
├── migrations/
│   └── 001_create_contracts_table.sql
│
├── hardhat.config.js
├── package.json
├── .env.example
├── Dockerfile
└── docker-compose.yml
```

---

## 3. DEPENDENCIAS E INSTALACIÓN

### Paso 1 — Crear el proyecto

```bash
mkdir blockchain-service && cd blockchain-service
npm init -y
```

### Paso 2 — Instalar dependencias de producción

```bash
npm install \
  express \
  ethers \
  sequelize \
  pg \
  pg-hstore \
  redis \
  ioredis \
  bull \
  multer \
  @aws-sdk/client-s3 \
  @aws-sdk/lib-storage \
  crypto \
  dotenv \
  express-validator \
  express-rate-limit \
  jsonwebtoken \
  helmet \
  cors \
  morgan \
  winston \
  opossum \
  uuid \
  axios \
  http-status-codes
```

### Paso 3 — Instalar dependencias de desarrollo

```bash
npm install --save-dev \
  hardhat \
  @nomicfoundation/hardhat-toolbox \
  @nomicfoundation/hardhat-ethers \
  nodemon \
  jest \
  supertest
```

### Paso 4 — Inicializar Hardhat

```bash
npx hardhat init
# Seleccionar: "Create a JavaScript project"
```

---

## 4. CONTRATO INTELIGENTE (Solidity)

### `contracts/ContratoAlquiler.sol`

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title ContratoAlquiler
 * @dev Registra y verifica hashes SHA-256 de contratos de alquiler de vehículos.
 * Solo el owner (microservicio backend) puede registrar contratos.
 */
contract ContratoAlquiler {

    address public owner;

    struct RegistroContrato {
        string  hashDocumento;   // SHA-256 del PDF
        uint256 timestamp;       // Timestamp de registro
        address registradoPor;   // Wallet que registró
        bool    existe;          // Flag de existencia
    }

    // contratoId (UUID del sistema) => Registro
    mapping(string => RegistroContrato) private registros;

    // Lista de contratoIds registrados (para auditoría)
    string[] public listaContratos;

    // Eventos
    event ContratoRegistrado(
        string indexed contratoId,
        string hashDocumento,
        uint256 timestamp,
        address registradoPor
    );

    event ContratoVerificado(
        string indexed contratoId,
        bool esValido,
        uint256 timestamp
    );

    // Modificadores
    modifier soloOwner() {
        require(msg.sender == owner, "No autorizado: solo el owner puede registrar");
        _;
    }

    modifier contratoNoExiste(string memory contratoId) {
        require(!registros[contratoId].existe, "El contrato ya fue registrado");
        _;
    }

    modifier contratoExiste(string memory contratoId) {
        require(registros[contratoId].existe, "El contrato no existe en blockchain");
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    /**
     * @dev Registra el hash de un contrato. Solo puede llamarse una vez por contratoId.
     */
    function registrarContrato(
        string memory contratoId,
        string memory hashDocumento
    )
        external
        soloOwner
        contratoNoExiste(contratoId)
    {
        require(bytes(contratoId).length > 0, "contratoId no puede estar vacio");
        require(bytes(hashDocumento).length == 64, "Hash SHA-256 debe tener 64 caracteres hex");

        registros[contratoId] = RegistroContrato({
            hashDocumento:  hashDocumento,
            timestamp:      block.timestamp,
            registradoPor:  msg.sender,
            existe:         true
        });

        listaContratos.push(contratoId);

        emit ContratoRegistrado(
            contratoId,
            hashDocumento,
            block.timestamp,
            msg.sender
        );
    }

    /**
     * @dev Verifica si el hash de un documento coincide con el registrado.
     */
    function verificarContrato(
        string memory contratoId,
        string memory hashDocumento
    )
        external
        contratoExiste(contratoId)
        returns (bool esValido)
    {
        esValido = keccak256(bytes(registros[contratoId].hashDocumento))
                   == keccak256(bytes(hashDocumento));

        emit ContratoVerificado(contratoId, esValido, block.timestamp);
        return esValido;
    }

    /**
     * @dev Obtiene el registro completo de un contrato (solo lectura).
     */
    function obtenerRegistro(string memory contratoId)
        external
        view
        contratoExiste(contratoId)
        returns (
            string memory hashDocumento,
            uint256 timestamp,
            address registradoPor
        )
    {
        RegistroContrato memory reg = registros[contratoId];
        return (reg.hashDocumento, reg.timestamp, reg.registradoPor);
    }

    /**
     * @dev Verifica si un contratoId ya fue registrado.
     */
    function existeContrato(string memory contratoId)
        external
        view
        returns (bool)
    {
        return registros[contratoId].existe;
    }

    /**
     * @dev Retorna el total de contratos registrados.
     */
    function totalContratos() external view returns (uint256) {
        return listaContratos.length;
    }
}
```

### `scripts/deploy.js`

```javascript
const hre = require("hardhat");

async function main() {
  console.log("Desplegando ContratoAlquiler...");

  const ContratoAlquiler = await hre.ethers.getContractFactory("ContratoAlquiler");
  const contrato = await ContratoAlquiler.deploy();
  await contrato.waitForDeployment();

  const address = await contrato.getAddress();
  console.log(`✅ Contrato desplegado en: ${address}`);
  console.log(`   Red: ${hre.network.name}`);
  console.log(`   Guarda esta dirección en CONTRACT_ADDRESS del .env`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
```

---

## 5. CONFIGURACIÓN

### `hardhat.config.js`

```javascript
require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

module.exports = {
  solidity: "0.8.19",
  networks: {
    sepolia: {
      url: process.env.RPC_URL,          // Infura o Alchemy
      accounts: [process.env.PRIVATE_KEY]
    },
    localhost: {
      url: "http://127.0.0.1:8545"
    }
  }
};
```

### `.env.example`

```env
# ── Servidor ──────────────────────────────────
NODE_ENV=development
PORT=3005
SERVICE_NAME=blockchain-service

# ── JWT (compartido entre microservicios) ──────
JWT_SECRET=super_secreto_compartido_entre_servicios

# ── Blockchain ─────────────────────────────────
# Obtener en: https://www.alchemy.com o https://infura.io
RPC_URL=https://eth-sepolia.g.alchemy.com/v2/TU_API_KEY
PRIVATE_KEY=0xtu_clave_privada_de_wallet          # NUNCA commitear
CONTRACT_ADDRESS=0xDirección_del_contrato_desplegado
CHAIN_ID=11155111                                  # Sepolia testnet

# Confirmaciones mínimas antes de considerar tx final
TX_CONFIRMATIONS=2
TX_TIMEOUT_MS=120000

# ── PostgreSQL ─────────────────────────────────
DB_HOST=localhost
DB_PORT=5432
DB_NAME=blockchain_db
DB_USER=blockchain_user
DB_PASSWORD=blockchain_pass
DB_POOL_MAX=10
DB_POOL_MIN=2

# ── Redis ──────────────────────────────────────
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
CACHE_TTL_SECONDS=3600

# ── AWS S3 ─────────────────────────────────────
AWS_ACCESS_KEY_ID=tu_access_key
AWS_SECRET_ACCESS_KEY=tu_secret_key
AWS_REGION=us-east-1
S3_BUCKET_CONTRACTS=rentacar-contratos-prod

# ── Circuit Breaker ────────────────────────────
CB_FAILURE_THRESHOLD=5
CB_SUCCESS_THRESHOLD=2
CB_TIMEOUT_MS=10000
CB_RESET_TIMEOUT_MS=30000
```

---

## 6. CÓDIGO FUENTE COMPLETO

### `src/config/env.js`

```javascript
const required = [
  "JWT_SECRET", "RPC_URL", "PRIVATE_KEY", "CONTRACT_ADDRESS",
  "DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD",
  "REDIS_HOST", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY",
  "S3_BUCKET_CONTRACTS"
];

function validateEnv() {
  const missing = required.filter(key => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Variables de entorno faltantes: ${missing.join(", ")}`);
  }
}

module.exports = { validateEnv };
```

### `src/config/database.js`

```javascript
const { Sequelize } = require("sequelize");

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host:    process.env.DB_HOST,
    port:    parseInt(process.env.DB_PORT) || 5432,
    dialect: "postgres",
    logging: process.env.NODE_ENV === "development" ? console.log : false,
    pool: {
      max:     parseInt(process.env.DB_POOL_MAX) || 10,
      min:     parseInt(process.env.DB_POOL_MIN) || 2,
      acquire: 30000,
      idle:    10000
    },
    retry: {
      max: 3,
      match: [/SequelizeConnectionError/, /SequelizeConnectionRefusedError/]
    }
  }
);

async function connectDB() {
  let retries = 5;
  while (retries > 0) {
    try {
      await sequelize.authenticate();
      console.log("✅ PostgreSQL conectado");
      return;
    } catch (err) {
      retries--;
      console.warn(`⚠️  DB no disponible. Reintentos restantes: ${retries}`);
      if (retries === 0) throw err;
      await new Promise(res => setTimeout(res, 3000));
    }
  }
}

module.exports = { sequelize, connectDB };
```

### `src/config/redis.js`

```javascript
const Redis = require("ioredis");

const redis = new Redis({
  host:       process.env.REDIS_HOST || "localhost",
  port:       parseInt(process.env.REDIS_PORT) || 6379,
  password:   process.env.REDIS_PASSWORD || undefined,
  retryStrategy: (times) => Math.min(times * 500, 5000),
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
});

redis.on("connect",  () => console.log("✅ Redis conectado"));
redis.on("error",    (err) => console.error("❌ Redis error:", err.message));
redis.on("reconnecting", () => console.warn("⚠️  Redis reconectando..."));

async function connectRedis() {
  try {
    await redis.connect();
  } catch (err) {
    console.error("Redis no disponible (el servicio seguirá sin caché):", err.message);
  }
}

module.exports = { redis, connectRedis };
```

### `src/config/blockchain.js`

```javascript
const { ethers } = require("ethers");
const CONTRACT_ABI = require("../../artifacts/contracts/ContratoAlquiler.sol/ContratoAlquiler.json").abi;

let provider, wallet, contract;

async function connectBlockchain() {
  try {
    provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
    await provider.getNetwork(); // Verifica conexión

    wallet   = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
    contract = new ethers.Contract(process.env.CONTRACT_ADDRESS, CONTRACT_ABI, wallet);

    const network = await provider.getNetwork();
    console.log(`✅ Blockchain conectado: red ${network.name} (chainId: ${network.chainId})`);
  } catch (err) {
    console.error("❌ Error conectando blockchain:", err.message);
    throw err;
  }
}

function getContract()  { return contract; }
function getProvider()  { return provider; }
function getWallet()    { return wallet; }

module.exports = { connectBlockchain, getContract, getProvider, getWallet };
```

### `src/config/s3.js`

```javascript
const { S3Client } = require("@aws-sdk/client-s3");

const s3Client = new S3Client({
  region:      process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId:     process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY
  }
});

module.exports = { s3Client };
```

---

### `src/models/Contract.js`

```javascript
const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

/**
 * Estado local del contrato — fuente de verdad para consultas rápidas.
 * La blockchain es la fuente de verdad FINAL para verificación.
 *
 * Estados del ciclo de vida:
 *  PENDING_BLOCKCHAIN → Guardado en DB, aún no confirmado en blockchain
 *  CONFIRMED          → Confirmado en blockchain (tx con N confirmaciones)
 *  FAILED             → Falló el registro en blockchain (se reintentará)
 *  VERIFIED_OK        → Última verificación: documento íntegro
 *  VERIFIED_TAMPERED  → Última verificación: documento alterado ⚠️
 */
const Contract = sequelize.define("Contract", {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true
  },
  contratoId: {
    type:      DataTypes.STRING(100),
    allowNull: false,
    unique:    true,
    field:     "contrato_id"
  },
  hashDocumento: {
    type:      DataTypes.STRING(64),
    allowNull: false,
    field:     "hash_documento"
  },
  s3Key: {
    type:      DataTypes.STRING(500),
    allowNull: false,
    field:     "s3_key"
  },
  s3Url: {
    type:      DataTypes.TEXT,
    allowNull: true,
    field:     "s3_url"
  },
  txHash: {
    type:      DataTypes.STRING(66),
    allowNull: true,
    field:     "tx_hash"
  },
  blockNumber: {
    type:      DataTypes.INTEGER,
    allowNull: true,
    field:     "block_number"
  },
  status: {
    type:         DataTypes.ENUM(
      "PENDING_BLOCKCHAIN",
      "CONFIRMED",
      "FAILED",
      "VERIFIED_OK",
      "VERIFIED_TAMPERED"
    ),
    defaultValue: "PENDING_BLOCKCHAIN",
    allowNull:    false
  },
  retryCount: {
    type:         DataTypes.INTEGER,
    defaultValue: 0,
    field:        "retry_count"
  },
  lastError: {
    type:      DataTypes.TEXT,
    allowNull: true,
    field:     "last_error"
  },
  clienteId: {
    type:      DataTypes.STRING(100),
    allowNull: false,
    field:     "cliente_id"
  },
  vehiculoId: {
    type:      DataTypes.STRING(100),
    allowNull: false,
    field:     "vehiculo_id"
  },
  reservaId: {
    type:      DataTypes.STRING(100),
    allowNull: false,
    field:     "reserva_id"
  },
  confirmedAt: {
    type:      DataTypes.DATE,
    allowNull: true,
    field:     "confirmed_at"
  },
  lastVerifiedAt: {
    type:      DataTypes.DATE,
    allowNull: true,
    field:     "last_verified_at"
  }
}, {
  tableName:   "contracts",
  underscored: true,
  timestamps:  true,
  indexes: [
    { fields: ["contrato_id"] },
    { fields: ["status"] },
    { fields: ["reserva_id"] },
    { fields: ["cliente_id"] }
  ]
});

module.exports = Contract;
```

---

### `src/services/circuitBreaker.js`

```javascript
const CircuitBreaker = require("opossum");

/**
 * Circuit Breaker para llamadas a la blockchain.
 * Evita cascada de fallos si Ethereum/RPC no responde.
 *
 *  CLOSED  → Funcionando normal (pasa todas las llamadas)
 *  OPEN    → Demasiados fallos, rechaza llamadas inmediatamente
 *  HALF    → Prueba si el servicio se recuperó
 */
function createBlockchainBreaker(fn) {
  const options = {
    timeout:          parseInt(process.env.TX_TIMEOUT_MS) || 120000,
    errorThresholdPercentage: parseInt(process.env.CB_FAILURE_THRESHOLD) || 50,
    successThreshold: parseInt(process.env.CB_SUCCESS_THRESHOLD) || 2,
    resetTimeout:     parseInt(process.env.CB_RESET_TIMEOUT_MS) || 30000,
    volumeThreshold:  3  // Mínimo de llamadas para activar el breaker
  };

  const breaker = new CircuitBreaker(fn, options);

  breaker.on("open",    () => console.warn("🔴 Circuit Breaker ABIERTO — blockchain no disponible"));
  breaker.on("halfOpen",() => console.info("🟡 Circuit Breaker SEMI-ABIERTO — probando recuperación"));
  breaker.on("close",   () => console.info("🟢 Circuit Breaker CERRADO — blockchain disponible"));
  breaker.on("fallback", (result) => console.warn("⚡ Fallback activado:", result));

  return breaker;
}

module.exports = { createBlockchainBreaker };
```

---

### `src/services/hashService.js`

```javascript
const crypto = require("crypto");
const fs     = require("fs");

/**
 * Genera hash SHA-256 de un buffer o archivo.
 * El hash es determinístico: mismo PDF = mismo hash.
 */
function hashBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function hashFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  return hashBuffer(buffer);
}

/**
 * Verifica que un buffer produce el hash esperado.
 */
function verifyHash(buffer, expectedHash) {
  const actualHash = hashBuffer(buffer);
  return {
    valid:        actualHash === expectedHash,
    actualHash,
    expectedHash
  };
}

module.exports = { hashBuffer, hashFile, verifyHash };
```

---

### `src/services/s3Service.js`

```javascript
const { PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { s3Client } = require("../config/s3");
const { v4: uuidv4 } = require("uuid");

const BUCKET = process.env.S3_BUCKET_CONTRACTS;

/**
 * Sube un PDF a S3 y retorna la clave y URL firmada.
 */
async function uploadContract(buffer, contratoId, contentType = "application/pdf") {
  const key = `contratos/${new Date().getFullYear()}/${contratoId}.pdf`;

  await s3Client.send(new PutObjectCommand({
    Bucket:      BUCKET,
    Key:         key,
    Body:        buffer,
    ContentType: contentType,
    Metadata: {
      "contrato-id": contratoId,
      "upload-date": new Date().toISOString()
    },
    ServerSideEncryption: "AES256"  // Encriptación en reposo
  }));

  return { key };
}

/**
 * Genera URL pre-firmada (válida 1 hora) para descarga segura.
 */
async function getSignedDownloadUrl(key, expiresInSeconds = 3600) {
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  const url = await getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
  return url;
}

/**
 * Descarga el PDF desde S3 y retorna el buffer.
 */
async function downloadContract(key) {
  const response = await s3Client.send(new GetObjectCommand({
    Bucket: BUCKET,
    Key:    key
  }));

  const chunks = [];
  for await (const chunk of response.Body) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Verifica si un objeto existe en S3 sin descargarlo.
 */
async function existsInS3(key) {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

module.exports = { uploadContract, getSignedDownloadUrl, downloadContract, existsInS3 };
```

---

### `src/services/blockchainService.js`

```javascript
const { getContract, getProvider } = require("../config/blockchain");
const { createBlockchainBreaker }  = require("./circuitBreaker");
const { redis }                    = require("../config/redis");
const Contract                     = require("../models/Contract");
const logger                       = require("../config/logger");

const CONFIRMATIONS = parseInt(process.env.TX_CONFIRMATIONS) || 2;
const CACHE_TTL     = parseInt(process.env.CACHE_TTL_SECONDS) || 3600;

// ── Función interna de registro en blockchain ────────────────────────────────
async function _registrarEnBlockchain(contratoId, hashDocumento) {
  const contract = getContract();
  const tx = await contract.registrarContrato(contratoId, hashDocumento);

  logger.info(`Tx enviada: ${tx.hash}`);

  // Esperar N confirmaciones antes de considerar finalizada
  const receipt = await tx.wait(CONFIRMATIONS);

  return {
    txHash:      receipt.hash,
    blockNumber: receipt.blockNumber,
    gasUsed:     receipt.gasUsed.toString()
  };
}

// ── Circuit Breaker wrapping la función ─────────────────────────────────────
const blockchainBreaker = createBlockchainBreaker(_registrarEnBlockchain);

// Fallback: guarda la tx como PENDING para reintento posterior
blockchainBreaker.fallback((contratoId) => {
  return { fallback: true, contratoId, message: "Blockchain no disponible, se reintentará" };
});

// ── Servicio público ─────────────────────────────────────────────────────────

/**
 * Registra un contrato en blockchain.
 * Si la blockchain no responde, el registro queda en PENDING_BLOCKCHAIN
 * y el job de reintentos lo procesará.
 */
async function registrarContrato(contratoId, hashDocumento) {
  const result = await blockchainBreaker.fire(contratoId, hashDocumento);

  if (result?.fallback) {
    logger.warn(`Fallback activado para ${contratoId}. Se reintentará.`);
    return { success: false, fallback: true, ...result };
  }

  // Cachear el hash para verificaciones rápidas
  await cacheHash(contratoId, hashDocumento);

  return { success: true, ...result };
}

/**
 * Verifica la integridad de un contrato comparando su hash.
 * Estrategia: Cache → DB → Blockchain (en ese orden de latencia).
 */
async function verificarContrato(contratoId, hashDocumento) {
  // 1. Intentar desde caché
  const cached = await getCachedHash(contratoId);
  if (cached) {
    logger.info(`Verificación desde caché: ${contratoId}`);
    return {
      valido:  cached === hashDocumento,
      fuente:  "cache",
      contratoId
    };
  }

  // 2. Intentar desde DB local (consistencia eventual)
  const registro = await Contract.findOne({ where: { contratoId } });
  if (registro?.status === "CONFIRMED") {
    const valido = registro.hashDocumento === hashDocumento;
    await cacheHash(contratoId, registro.hashDocumento);
    return { valido, fuente: "database", contratoId };
  }

  // 3. Consultar blockchain directamente (costoso pero authoritative)
  const contract = getContract();
  const existe   = await contract.existeContrato(contratoId);
  if (!existe) {
    return { valido: false, fuente: "blockchain", contratoId, error: "No registrado" };
  }

  const esValido = await contract.verificarContrato.staticCall(contratoId, hashDocumento);
  await cacheHash(contratoId, hashDocumento); // cachear si es válido

  return { valido: esValido, fuente: "blockchain", contratoId };
}

/**
 * Obtiene el registro completo desde blockchain.
 */
async function obtenerRegistroBlockchain(contratoId) {
  const contract = getContract();
  const [hashDocumento, timestamp, registradoPor] = await contract.obtenerRegistro(contratoId);
  return {
    contratoId,
    hashDocumento,
    timestamp: new Date(Number(timestamp) * 1000).toISOString(),
    registradoPor,
    red:        (await getProvider().getNetwork()).name
  };
}

// ── Helpers de caché ─────────────────────────────────────────────────────────
async function cacheHash(contratoId, hash) {
  try {
    await redis.setex(`contract:hash:${contratoId}`, CACHE_TTL, hash);
  } catch { /* Redis puede estar caído, no es crítico */ }
}

async function getCachedHash(contratoId) {
  try {
    return await redis.get(`contract:hash:${contratoId}`);
  } catch {
    return null;
  }
}

module.exports = { registrarContrato, verificarContrato, obtenerRegistroBlockchain };
```

---

### `src/services/queueService.js`

```javascript
const Bull    = require("bull");
const { redis } = require("../config/redis");

// Cola para reintentos de transacciones fallidas
const blockchainQueue = new Bull("blockchain-retry", {
  redis: {
    host:     process.env.REDIS_HOST,
    port:     parseInt(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined
  },
  defaultJobOptions: {
    attempts:  5,
    backoff: {
      type:  "exponential",
      delay: 5000     // 5s, 10s, 20s, 40s, 80s
    },
    removeOnComplete: 100,
    removeOnFail:     50
  }
});

blockchainQueue.on("completed", (job) => {
  console.log(`✅ Job ${job.id} completado: contrato ${job.data.contratoId}`);
});

blockchainQueue.on("failed", (job, err) => {
  console.error(`❌ Job ${job.id} falló (intento ${job.attemptsMade}): ${err.message}`);
});

/**
 * Encola un contrato para registro en blockchain.
 */
async function encolarRegistro(data) {
  const job = await blockchainQueue.add("registrar", data, {
    priority: 1
  });
  return job.id;
}

module.exports = { blockchainQueue, encolarRegistro };
```

---

### `src/jobs/retryFailedTx.js`

```javascript
const { blockchainQueue }    = require("../services/queueService");
const { getContract }        = require("../config/blockchain");
const Contract               = require("../models/Contract");
const logger                 = require("../config/logger");

const CONFIRMATIONS = parseInt(process.env.TX_CONFIRMATIONS) || 2;

/**
 * Worker que procesa la cola de reintentos.
 * Se ejecuta automáticamente con Bull.
 */
blockchainQueue.process("registrar", async (job) => {
  const { contratoId, hashDocumento, dbId } = job.data;

  logger.info(`Procesando reintento ${job.attemptsMade + 1} para ${contratoId}`);

  const contract = getContract();

  // Verificar si ya fue registrado (idempotencia)
  const yaExiste = await contract.existeContrato(contratoId);
  if (yaExiste) {
    logger.info(`Contrato ${contratoId} ya existe en blockchain. Actualizando DB.`);
    await Contract.update(
      { status: "CONFIRMED", confirmedAt: new Date() },
      { where: { contratoId } }
    );
    return { alreadyExists: true };
  }

  // Intentar registrar
  const tx      = await contract.registrarContrato(contratoId, hashDocumento);
  const receipt = await tx.wait(CONFIRMATIONS);

  // Actualizar DB con datos de la transacción
  await Contract.update({
    status:      "CONFIRMED",
    txHash:      receipt.hash,
    blockNumber: receipt.blockNumber,
    confirmedAt: new Date(),
    lastError:   null
  }, {
    where: { contratoId }
  });

  logger.info(`✅ Reintento exitoso para ${contratoId}: tx ${receipt.hash}`);
  return { txHash: receipt.hash };
});

// Procesamiento de fallos finales (5 intentos agotados)
blockchainQueue.on("failed", async (job, err) => {
  if (job.attemptsMade >= job.opts.attempts) {
    await Contract.update({
      status:     "FAILED",
      lastError:  err.message,
      retryCount: job.attemptsMade
    }, {
      where: { contratoId: job.data.contratoId }
    });
    logger.error(`FALLO FINAL contrato ${job.data.contratoId}: ${err.message}`);
  }
});

module.exports = blockchainQueue;
```

---

### `src/controllers/contractController.js`

```javascript
const multer             = require("multer");
const { v4: uuidv4 }    = require("uuid");
const { StatusCodes }   = require("http-status-codes");
const { hashBuffer }    = require("../services/hashService");
const blockchainSvc     = require("../services/blockchainService");
const s3Svc             = require("../services/s3Service");
const { encolarRegistro } = require("../services/queueService");
const Contract           = require("../models/Contract");
const { sequelize }      = require("../config/database");
const logger             = require("../config/logger");

// Multer en memoria (máx 20MB)
const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== "application/pdf") {
      return cb(new Error("Solo se permiten archivos PDF"));
    }
    cb(null, true);
  }
});

/**
 * POST /api/contracts/register
 * Registra un contrato PDF en S3 y en blockchain.
 *
 * Body (multipart/form-data):
 *   - pdf: archivo PDF
 *   - contratoId: string (UUID del sistema de documentos)
 *   - clienteId: string
 *   - vehiculoId: string
 *   - reservaId: string
 */
const registerContract = [
  upload.single("pdf"),
  async (req, res, next) => {
    // Transacción DB para atomicidad local
    const t = await sequelize.transaction();
    try {
      const { contratoId, clienteId, vehiculoId, reservaId } = req.body;
      const pdfBuffer = req.file.buffer;

      // 1. Verificar que no esté ya registrado (idempotencia)
      const existing = await Contract.findOne({ where: { contratoId }, transaction: t });
      if (existing) {
        await t.rollback();
        return res.status(StatusCodes.CONFLICT).json({
          error:   "ALREADY_EXISTS",
          message: "Este contrato ya fue registrado",
          data:    { contratoId, status: existing.status }
        });
      }

      // 2. Calcular hash SHA-256 del PDF
      const hashDocumento = hashBuffer(pdfBuffer);

      // 3. Subir PDF a S3
      const { key: s3Key } = await s3Svc.uploadContract(pdfBuffer, contratoId);

      // 4. Guardar en DB con status PENDING_BLOCKCHAIN (atomicidad local)
      const record = await Contract.create({
        contratoId,
        hashDocumento,
        s3Key,
        clienteId,
        vehiculoId,
        reservaId,
        status: "PENDING_BLOCKCHAIN"
      }, { transaction: t });

      await t.commit();

      // 5. Intentar registrar en blockchain (con circuit breaker)
      const bcResult = await blockchainSvc.registrarContrato(contratoId, hashDocumento);

      if (bcResult.success) {
        // Transacción confirmada: actualizar DB
        await Contract.update({
          status:      "CONFIRMED",
          txHash:      bcResult.txHash,
          blockNumber: bcResult.blockNumber,
          confirmedAt: new Date()
        }, { where: { contratoId } });

        logger.info(`Contrato ${contratoId} confirmado en blockchain: ${bcResult.txHash}`);
      } else {
        // Fallback: encolar para reintento
        await encolarRegistro({ contratoId, hashDocumento, dbId: record.id });
        logger.warn(`Contrato ${contratoId} encolado para reintento`);
      }

      // 6. Generar URL de descarga temporal
      const downloadUrl = await s3Svc.getSignedDownloadUrl(s3Key);

      return res.status(StatusCodes.CREATED).json({
        message:      "Contrato registrado exitosamente",
        data: {
          contratoId,
          hashDocumento,
          s3Key,
          downloadUrl,
          txHash:      bcResult.txHash || null,
          blockNumber: bcResult.blockNumber || null,
          status:      bcResult.success ? "CONFIRMED" : "PENDING_BLOCKCHAIN"
        }
      });

    } catch (err) {
      await t.rollback().catch(() => {});
      next(err);
    }
  }
];

/**
 * GET /api/contracts/:contratoId/verify
 * Verifica la integridad de un contrato.
 *
 * Query params (opcional):
 *   - recalculate=true → descarga el PDF de S3 y recalcula el hash
 */
async function verifyContract(req, res, next) {
  try {
    const { contratoId } = req.params;
    const { recalculate } = req.query;

    // Buscar registro en DB
    const record = await Contract.findOne({ where: { contratoId } });
    if (!record) {
      return res.status(StatusCodes.NOT_FOUND).json({
        error: "NOT_FOUND",
        message: "Contrato no encontrado en el sistema"
      });
    }

    let hashToVerify = record.hashDocumento;

    // Si se solicita recalcular, descargar el PDF de S3 y recalcular
    if (recalculate === "true") {
      const pdfBuffer  = await s3Svc.downloadContract(record.s3Key);
      const { hashBuffer } = require("../services/hashService");
      hashToVerify = hashBuffer(pdfBuffer);
    }

    // Verificar contra blockchain
    const verifyResult = await blockchainSvc.verificarContrato(
      contratoId,
      hashToVerify
    );

    // Actualizar timestamp de última verificación
    await Contract.update({
      lastVerifiedAt: new Date(),
      status: verifyResult.valido ? "VERIFIED_OK" : "VERIFIED_TAMPERED"
    }, { where: { contratoId } });

    const status = verifyResult.valido ? StatusCodes.OK : StatusCodes.CONFLICT;

    return res.status(status).json({
      message: verifyResult.valido
        ? "✅ Documento íntegro — no ha sido modificado"
        : "⚠️  Documento alterado — el hash no coincide",
      data: {
        contratoId,
        integro:       verifyResult.valido,
        fuente:        verifyResult.fuente,
        hashDocumento: hashToVerify,
        txHash:        record.txHash,
        registradoEn:  record.confirmedAt,
        verificadoEn:  new Date().toISOString()
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contracts/:contratoId
 * Obtiene el registro completo de un contrato (DB + blockchain).
 */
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

    // Generar URL temporal de descarga
    const downloadUrl = await s3Svc.getSignedDownloadUrl(record.s3Key);

    const response = {
      contratoId:     record.contratoId,
      hashDocumento:  record.hashDocumento,
      status:         record.status,
      txHash:         record.txHash,
      blockNumber:    record.blockNumber,
      clienteId:      record.clienteId,
      vehiculoId:     record.vehiculoId,
      reservaId:      record.reservaId,
      downloadUrl,
      registradoEn:   record.confirmedAt,
      creadoEn:       record.createdAt
    };

    // Opcionalmente consultar blockchain también
    if (includeBlockchain === "true" && record.status === "CONFIRMED") {
      try {
        const bcData = await blockchainSvc.obtenerRegistroBlockchain(contratoId);
        response.blockchain = bcData;
      } catch (bcErr) {
        response.blockchain = { error: "No disponible temporalmente" };
      }
    }

    return res.status(StatusCodes.OK).json({ data: response });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contracts
 * Lista contratos con filtros y paginación.
 */
async function listContracts(req, res, next) {
  try {
    const {
      status,
      clienteId,
      reservaId,
      page  = 1,
      limit = 10
    } = req.query;

    const where = {};
    if (status)    where.status    = status;
    if (clienteId) where.clienteId = clienteId;
    if (reservaId) where.reservaId = reservaId;

    const offset = (parseInt(page) - 1) * parseInt(limit);

    const { count, rows } = await Contract.findAndCountAll({
      where,
      limit:  parseInt(limit),
      offset,
      order:  [["createdAt", "DESC"]],
      attributes: { exclude: ["lastError"] }
    });

    return res.status(StatusCodes.OK).json({
      data: rows,
      pagination: {
        total:       count,
        page:        parseInt(page),
        limit:       parseInt(limit),
        totalPages:  Math.ceil(count / parseInt(limit))
      }
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contracts/pending
 * Lista contratos pendientes de confirmar en blockchain (para monitoreo).
 */
async function getPendingContracts(req, res, next) {
  try {
    const pending = await Contract.findAll({
      where: { status: ["PENDING_BLOCKCHAIN", "FAILED"] },
      order: [["createdAt", "ASC"]]
    });

    return res.status(StatusCodes.OK).json({
      data:  pending,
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
```

---

### `src/controllers/healthController.js`

```javascript
const { sequelize }   = require("../config/database");
const { redis }       = require("../config/redis");
const { getProvider } = require("../config/blockchain");
const { StatusCodes } = require("http-status-codes");

async function healthCheck(req, res) {
  const checks = {
    service:    "blockchain-service",
    timestamp:  new Date().toISOString(),
    status:     "ok",
    components: {}
  };

  // DB check
  try {
    await sequelize.authenticate();
    checks.components.database = { status: "ok" };
  } catch {
    checks.components.database = { status: "error" };
    checks.status = "degraded";
  }

  // Redis check
  try {
    await redis.ping();
    checks.components.cache = { status: "ok" };
  } catch {
    checks.components.cache = { status: "degraded", note: "Caché no disponible" };
  }

  // Blockchain check
  try {
    const block = await getProvider().getBlockNumber();
    checks.components.blockchain = { status: "ok", latestBlock: block };
  } catch {
    checks.components.blockchain = { status: "degraded", note: "RPC no responde" };
    checks.status = "degraded";
  }

  const httpStatus = checks.status === "ok"
    ? StatusCodes.OK
    : StatusCodes.SERVICE_UNAVAILABLE;

  return res.status(httpStatus).json(checks);
}

module.exports = { healthCheck };
```

---

### `src/middlewares/auth.js`

```javascript
const jwt = require("jsonwebtoken");
const { StatusCodes } = require("http-status-codes");

/**
 * Verifica el JWT inter-servicio.
 * Los microservicios se autentican con el mismo JWT_SECRET.
 */
function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(StatusCodes.UNAUTHORIZED).json({
      error: "UNAUTHORIZED",
      message: "Token de autorización requerido"
    });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.service = decoded;
    next();
  } catch {
    return res.status(StatusCodes.FORBIDDEN).json({
      error:   "FORBIDDEN",
      message: "Token inválido o expirado"
    });
  }
}

module.exports = authMiddleware;
```

### `src/middlewares/errorHandler.js`

```javascript
const { StatusCodes } = require("http-status-codes");
const logger = require("../config/logger");

function errorHandler(err, req, res, next) {
  logger.error(`${err.message}`, {
    stack:  err.stack,
    url:    req.url,
    method: req.method
  });

  // Error de ethers.js (blockchain)
  if (err.code && err.code.startsWith("CALL_EXCEPTION")) {
    return res.status(StatusCodes.BAD_GATEWAY).json({
      error:   "BLOCKCHAIN_ERROR",
      message: "Error al interactuar con la blockchain",
      detail:  err.reason || err.message
    });
  }

  // Error de validación
  if (err.name === "ValidationError" || err.type === "entity.too.large") {
    return res.status(StatusCodes.UNPROCESSABLE_ENTITY).json({
      error:   "VALIDATION_ERROR",
      message: err.message
    });
  }

  // Error de Sequelize
  if (err.name?.startsWith("Sequelize")) {
    return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
      error:   "DATABASE_ERROR",
      message: "Error de base de datos"
    });
  }

  return res.status(err.statusCode || StatusCodes.INTERNAL_SERVER_ERROR).json({
    error:   "INTERNAL_ERROR",
    message: err.message || "Error interno del servidor"
  });
}

module.exports = errorHandler;
```

### `src/middlewares/validator.js`

```javascript
const { body, param, validationResult } = require("express-validator");
const { StatusCodes } = require("http-status-codes");

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      error:  "VALIDATION_ERROR",
      errors: errors.array()
    });
  }
  next();
}

const registerRules = [
  body("contratoId").isUUID().withMessage("contratoId debe ser un UUID válido"),
  body("clienteId").notEmpty().withMessage("clienteId requerido"),
  body("vehiculoId").notEmpty().withMessage("vehiculoId requerido"),
  body("reservaId").notEmpty().withMessage("reservaId requerido"),
];

const contratoIdRule = [
  param("contratoId").isUUID().withMessage("contratoId debe ser un UUID válido")
];

module.exports = { validate, registerRules, contratoIdRule };
```

---

### `src/routes/contractRoutes.js`

```javascript
const express  = require("express");
const router   = express.Router();
const ctrl     = require("../controllers/contractController");
const auth     = require("../middlewares/auth");
const { validate, registerRules, contratoIdRule } = require("../middlewares/validator");

// Todas las rutas requieren autenticación inter-servicio
router.use(auth);

// POST /api/contracts/register
router.post("/register", registerRules, validate, ...ctrl.registerContract);

// GET /api/contracts/pending
router.get("/pending", ctrl.getPendingContracts);

// GET /api/contracts
router.get("/", ctrl.listContracts);

// GET /api/contracts/:contratoId
router.get("/:contratoId", contratoIdRule, validate, ctrl.getContract);

// GET /api/contracts/:contratoId/verify
router.get("/:contratoId/verify", contratoIdRule, validate, ctrl.verifyContract);

module.exports = router;
```

---

### `src/app.js`

```javascript
require("dotenv").config();
const express        = require("express");
const helmet         = require("helmet");
const cors           = require("cors");
const morgan         = require("morgan");
const rateLimit      = require("express-rate-limit");
const { validateEnv }        = require("./config/env");
const { connectDB, sequelize } = require("./config/database");
const { connectBlockchain }    = require("./config/blockchain");
const { connectRedis }         = require("./config/redis");
const Contract                 = require("./models/Contract");
const contractRoutes           = require("./routes/contractRoutes");
const { healthCheck }          = require("./controllers/healthController");
const errorHandler             = require("./middlewares/errorHandler");

// Cargar worker de reintentos
require("./jobs/retryFailedTx");

async function bootstrap() {
  // Validar variables de entorno antes de arrancar
  validateEnv();

  const app = express();

  // ── Seguridad ────────────────────────────────────────────────────────────
  app.use(helmet());
  app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(",") || "*" }));

  // ── Rate limiting ────────────────────────────────────────────────────────
  app.use(rateLimit({
    windowMs: 60 * 1000,  // 1 minuto
    max:      60,         // 60 peticiones por minuto
    message:  { error: "RATE_LIMIT", message: "Demasiadas peticiones" }
  }));

  // ── Parsing ──────────────────────────────────────────────────────────────
  app.use(express.json({ limit: "1mb" }));
  app.use(morgan("combined"));

  // ── Rutas ────────────────────────────────────────────────────────────────
  app.get("/health", healthCheck);
  app.use("/api/contracts", contractRoutes);

  // Ruta 404
  app.use((req, res) => res.status(404).json({ error: "NOT_FOUND" }));

  // Error handler global
  app.use(errorHandler);

  // ── Conexiones ───────────────────────────────────────────────────────────
  await connectDB();
  await sequelize.sync({ alter: process.env.NODE_ENV === "development" });
  await connectBlockchain();
  await connectRedis();

  const PORT = parseInt(process.env.PORT) || 3005;
  app.listen(PORT, () => {
    console.log(`🚀 Blockchain Service corriendo en puerto ${PORT}`);
    console.log(`   Entorno: ${process.env.NODE_ENV}`);
  });
}

bootstrap().catch((err) => {
  console.error("Error fatal al iniciar:", err);
  process.exit(1);
});
```

---

### `src/config/logger.js`

```javascript
const winston = require("winston");

const logger = winston.createLogger({
  level:  process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.errors({ stack: true }),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    new winston.transports.File({ filename: "logs/error.log", level: "error" }),
    new winston.transports.File({ filename: "logs/combined.log" })
  ]
});

module.exports = logger;
```

---

## 7. ENDPOINTS DE LA API

### Resumen

| Método | Endpoint | Descripción | Auth |
|--------|----------|-------------|------|
| GET    | `/health` | Estado del microservicio y sus dependencias | No |
| POST   | `/api/contracts/register` | Registra PDF en S3 + hash en blockchain | JWT |
| GET    | `/api/contracts` | Lista contratos con filtros | JWT |
| GET    | `/api/contracts/pending` | Contratos pendientes de blockchain | JWT |
| GET    | `/api/contracts/:id` | Detalle de un contrato | JWT |
| GET    | `/api/contracts/:id/verify` | Verifica integridad del documento | JWT |

### Ejemplos de uso

**Registrar un contrato:**
```http
POST /api/contracts/register
Authorization: Bearer <jwt_token>
Content-Type: multipart/form-data

pdf=<archivo.pdf>
contratoId=550e8400-e29b-41d4-a716-446655440000
clienteId=cliente_123
vehiculoId=vehiculo_456
reservaId=reserva_789
```

**Respuesta:**
```json
{
  "message": "Contrato registrado exitosamente",
  "data": {
    "contratoId": "550e8400-e29b-41d4-a716-446655440000",
    "hashDocumento": "a3f5d2...64chars",
    "s3Key": "contratos/2026/550e8400...pdf",
    "downloadUrl": "https://s3.amazonaws.com/...",
    "txHash": "0xabc123...",
    "blockNumber": 6789012,
    "status": "CONFIRMED"
  }
}
```

**Verificar integridad:**
```http
GET /api/contracts/550e8400-e29b-41d4-a716-446655440000/verify
Authorization: Bearer <jwt_token>
```

**Respuesta (íntegro):**
```json
{
  "message": "✅ Documento íntegro — no ha sido modificado",
  "data": {
    "contratoId": "550e8400...",
    "integro": true,
    "fuente": "cache",
    "txHash": "0xabc123...",
    "registradoEn": "2026-05-21T14:30:00Z",
    "verificadoEn": "2026-05-21T15:00:00Z"
  }
}
```

---

## 8. MIGRACIÓN DE BASE DE DATOS

### `migrations/001_create_contracts_table.sql`

```sql
CREATE TYPE contract_status AS ENUM (
  'PENDING_BLOCKCHAIN',
  'CONFIRMED',
  'FAILED',
  'VERIFIED_OK',
  'VERIFIED_TAMPERED'
);

CREATE TABLE contracts (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  contrato_id     VARCHAR(100) NOT NULL UNIQUE,
  hash_documento  CHAR(64)     NOT NULL,
  s3_key          VARCHAR(500) NOT NULL,
  s3_url          TEXT,
  tx_hash         CHAR(66),
  block_number    INTEGER,
  status          contract_status NOT NULL DEFAULT 'PENDING_BLOCKCHAIN',
  retry_count     INTEGER      NOT NULL DEFAULT 0,
  last_error      TEXT,
  cliente_id      VARCHAR(100) NOT NULL,
  vehiculo_id     VARCHAR(100) NOT NULL,
  reserva_id      VARCHAR(100) NOT NULL,
  confirmed_at    TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contracts_contrato_id  ON contracts(contrato_id);
CREATE INDEX idx_contracts_status       ON contracts(status);
CREATE INDEX idx_contracts_reserva_id   ON contracts(reserva_id);
CREATE INDEX idx_contracts_cliente_id   ON contracts(cliente_id);
```

---

## 9. DOCKER

### `Dockerfile`

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Solo instalar dependencias de producción
COPY package*.json ./
RUN npm ci --only=production

# Copiar ABI del contrato (generado por Hardhat)
COPY artifacts/ ./artifacts/
COPY src/ ./src/

RUN mkdir -p logs

EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD wget -qO- http://localhost:3005/health || exit 1

CMD ["node", "src/app.js"]
```

### `docker-compose.yml`

```yaml
version: "3.9"

services:

  blockchain-service:
    build: .
    ports:
      - "3005:3005"
    env_file: .env
    depends_on:
      postgres:
        condition: service_healthy
      redis:
        condition: service_healthy
    restart: unless-stopped
    networks:
      - rentacar-network

  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB:       blockchain_db
      POSTGRES_USER:     blockchain_user
      POSTGRES_PASSWORD: blockchain_pass
    volumes:
      - postgres_data:/var/lib/postgresql/data
      - ./migrations:/docker-entrypoint-initdb.d
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U blockchain_user -d blockchain_db"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - rentacar-network

  redis:
    image: redis:7-alpine
    command: redis-server --save 60 1 --loglevel warning
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - rentacar-network

volumes:
  postgres_data:
  redis_data:

networks:
  rentacar-network:
    external: true   # Red compartida con los demás microservicios
```

---

## 10. PACKAGE.JSON

```json
{
  "name": "blockchain-service",
  "version": "1.0.0",
  "scripts": {
    "start":      "node src/app.js",
    "dev":        "nodemon src/app.js",
    "compile":    "npx hardhat compile",
    "deploy:local": "npx hardhat run scripts/deploy.js --network localhost",
    "deploy:sepolia": "npx hardhat run scripts/deploy.js --network sepolia",
    "node:local": "npx hardhat node",
    "migrate":    "psql -f migrations/001_create_contracts_table.sql",
    "test":       "jest --forceExit --detectOpenHandles"
  }
}
```

---

## 11. FLUJO COMPLETO

```
Cliente firma contrato (app móvil)
        │
        ▼
Microservicio Documental (FastAPI/Node.js)
  - Genera el PDF firmado
  - Llama a POST /api/contracts/register
        │
        ▼
Blockchain Service recibe el PDF
  1. Calcula SHA-256 del PDF
  2. Sube PDF a Amazon S3
  3. Guarda registro en PostgreSQL (PENDING_BLOCKCHAIN)
  4. Llama al contrato Ethereum:
     ├── Si OK  → Actualiza DB a CONFIRMED con txHash
     └── Si FALLA → Circuit Breaker abre
                  → Encola en Bull para reintento
                  → Responde con status PENDING_BLOCKCHAIN

Job de reintentos (cada 5s/10s/20s...)
  - Lee cola Bull
  - Reintenta registrarContrato()
  - Si OK → Actualiza DB a CONFIRMED
  - Si 5 fallos → Marca FAILED, alerta al equipo

Microservicio Documental quiere verificar integridad:
  GET /api/contracts/:id/verify
        │
        ├─ Busca hash en Redis (caché) → respuesta < 1ms
        ├─ Si no hay caché → busca en PostgreSQL
        └─ Si no hay en DB → consulta Ethereum directamente
```

---

## PASOS PARA PONER EN MARCHA

```bash
# 1. Instalar dependencias
npm install && npm install --save-dev hardhat @nomicfoundation/hardhat-toolbox

# 2. Compilar el contrato
npm run compile

# 3. Probar localmente con Hardhat Node
npm run node:local
# En otra terminal:
npm run deploy:local

# 4. Copiar la dirección del contrato al .env como CONTRACT_ADDRESS

# 5. Para Sepolia Testnet (necesitas ETH de prueba):
# Ir a: https://sepoliafaucet.com para obtener ETH gratis
npm run deploy:sepolia

# 6. Levantar con Docker
docker-compose up --build
```
