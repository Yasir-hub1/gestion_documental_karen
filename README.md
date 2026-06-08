# Blockchain Service — Sistema Rent a Car

Microservicio Node.js que recibe contratos PDF, los almacena en **IPFS (Pinata)**, calcula su huella digital **SHA-256** y la registra en **Ethereum** para garantizar que el documento no fue alterado.

Pensado para ser consumido por el microservicio de **Gestión Documental** u otros servicios internos mediante **GraphQL** y autenticación **JWT**.

---

## ¿Qué hace este servicio?

| Responsabilidad | Descripción |
|-----------------|-------------|
| **Almacenar PDF** | Sube el archivo a IPFS via Pinata y devuelve CID + URL de descarga |
| **Generar hash** | Calcula SHA-256 del PDF (mismo archivo = mismo hash) |
| **Registrar en blockchain** | Guarda el hash en el contrato inteligente `ContratoAlquiler.sol` |
| **Estado local** | Persiste todo en PostgreSQL para consultas rápidas |
| **Verificar integridad** | Compara el hash actual contra caché, DB o blockchain |
| **Reintentos** | Si la blockchain falla, encola la transacción en Bull/Redis |

---

## Arquitectura

```mermaid
flowchart TB
    Cliente["Cliente / Postman / MS Documental"]
    GQL["GraphQL API\nPOST /graphql"]
    SVC["contractService"]
    IPFS["Pinata / IPFS"]
    PG["PostgreSQL"]
    BC["Ethereum\nContratoAlquiler.sol"]
    Redis["Redis\nCache + Cola Bull"]

    Cliente -->|"JWT + pdfBase64"| GQL
    GQL --> SVC
    SVC -->|"1. Subir PDF"| IPFS
    SVC -->|"2. Guardar registro"| PG
    SVC -->|"3. Registrar hash"| BC
    SVC -->|"Fallback / cache"| Redis
    BC -.->|"Reintentos"| Redis
```

### Stack tecnológico

- **Runtime:** Node.js + Express 5
- **API:** GraphQL (Apollo Server 5)
- **Base de datos:** PostgreSQL + Sequelize
- **Almacenamiento:** IPFS via Pinata
- **Blockchain:** Ethereum (Hardhat local / Sepolia) + ethers.js + Solidity
- **Cache y cola:** Redis + Bull
- **Resiliencia:** Circuit Breaker (opossum)
- **Documentación:** Swagger (`/api-docs`) + Apollo Sandbox (`/graphql`)

---

## Flujo completo: registrar un contrato

Cuando llega la mutation `registerContract`, el servicio ejecuta estos pasos en orden:

```
1. Autenticación JWT
2. Decodificar PDF (base64 → buffer)
3. Validar UUID y que no exista el contratoId
4. Calcular SHA-256 del PDF
5. Subir PDF a Pinata → obtener ipfsCid + ipfsUrl
6. Guardar en PostgreSQL (status: PENDING_BLOCKCHAIN)
7. Llamar al contrato inteligente: registrarContrato(contratoId, hash)
8. Si la tx confirma → status CONFIRMED + txHash
   Si falla → encolar reintento en Bull (status PENDING_BLOCKCHAIN)
9. Responder con el contrato registrado
```

### Diagrama de secuencia

```mermaid
sequenceDiagram
    participant C as Cliente GraphQL
    participant API as Apollo Server
    participant S as contractService
    participant P as Pinata/IPFS
    participant DB as PostgreSQL
    participant BC as Blockchain

    C->>API: registerContract(input)
    API->>S: registerContract(pdfBuffer, ...)
    S->>S: hash SHA-256 del PDF
    S->>P: pinFileToIPFS
    P-->>S: ipfsCid, ipfsUrl
    S->>DB: INSERT contract (PENDING_BLOCKCHAIN)
    S->>BC: registrarContrato(contratoId, hash)
    alt Tx confirmada
        BC-->>S: txHash, blockNumber
        S->>DB: UPDATE status = CONFIRMED
    else Blockchain no responde
        S->>DB: mantiene PENDING_BLOCKCHAIN
        S->>S: encolar reintento (Bull)
    end
    S-->>API: contract
    API-->>C: RegisterContractPayload
```

---

## ¿Qué hace la blockchain?

El contrato **`ContratoAlquiler.sol`** (Solidity) expone:

| Función | Qué hace |
|---------|----------|
| `registrarContrato(contratoId, hashDocumento)` | Guarda el hash SHA-256 en Ethereum. Solo el owner (wallet del servicio) puede registrar. Una vez por `contratoId`. |
| `verificarContrato(contratoId, hashDocumento)` | Compara un hash contra el registrado. Devuelve `true` si el documento es íntegro. |
| `existeContrato(contratoId)` | Indica si ya fue registrado |
| `obtenerRegistro(contratoId)` | Devuelve hash, timestamp y wallet que registró |

**Importante:** en blockchain **no se guarda el PDF**, solo el **hash de 64 caracteres hex**. El PDF vive en IPFS; la blockchain es la prueba inmutable de que ese hash existió en un momento dado.

### Redes soportadas

| Entorno | RPC | Comando setup |
|---------|-----|---------------|
| **Local (desarrollo)** | `http://127.0.0.1:8545` | `npm run node:local` + `npm run setup:local` |
| **Sepolia (testnet)** | Alchemy / Infura | `npm run deploy:sepolia` |

---

## ¿Cómo se envía el PDF?

La API es **GraphQL**. El PDF viaja como **string base64** en el campo `pdfBase64`.

```graphql
mutation Register($input: RegisterContractInput!) {
  registerContract(input: $input) {
    message
    contract {
      contratoId
      hashDocumento
      ipfsCid
      ipfsUrl
      downloadUrl
      status
      txHash
      blockNumber
    }
  }
}
```

**Variables:**

```json
{
  "input": {
    "contratoId": "550e8400-e29b-41d4-a716-446655440000",
    "clienteId": "cliente_001",
    "vehiculoId": "vehiculo_001",
    "reservaId": "reserva_001",
    "pdfBase64": "<PDF_CODIFICADO_EN_BASE64>"
  }
}
```

**Header obligatorio:**
```
Authorization: Bearer <JWT>
```

Generar JWT de prueba: `npm run token`

---

## Estados del contrato (PostgreSQL)

| Status | Significado |
|--------|-------------|
| `PENDING_BLOCKCHAIN` | PDF en IPFS y DB; tx aún no confirmada en blockchain |
| `CONFIRMED` | Hash registrado en blockchain con tx confirmada |
| `FAILED` | Agotados los reintentos (5 intentos via Bull) |
| `VERIFIED_OK` | Última verificación: documento íntegro |
| `VERIFIED_TAMPERED` | Última verificación: hash no coincide (documento alterado) |

---

## Verificación de integridad

Mutation `verifyContract(contratoId, recalculate)`:

1. **Cache (Redis)** — respuesta más rápida
2. **PostgreSQL** — si el contrato está `CONFIRMED`
3. **Blockchain** — fuente autoritativa si no hay caché ni DB

Con `recalculate: true` descarga el PDF desde IPFS, recalcula el SHA-256 y lo compara.

---

## API GraphQL

### Queries

| Operación | Descripción |
|-----------|-------------|
| `contract(contratoId, includeBlockchain)` | Detalle de un contrato |
| `contracts(filter, page, limit)` | Lista paginada con filtros |
| `pendingContracts` | Contratos pendientes o fallidos en blockchain |

### Mutations

| Operación | Descripción |
|-----------|-------------|
| `registerContract(input)` | Registrar PDF → IPFS + blockchain |
| `verifyContract(contratoId, recalculate)` | Verificar integridad del documento |

### Endpoints auxiliares

| URL | Descripción |
|-----|-------------|
| `POST /graphql` | API GraphQL principal |
| `GET /graphql` | Apollo Sandbox (documentación interactiva) |
| `GET /health` | Health check (REST, sin auth) |
| `GET /api-docs` | Swagger UI |

---

## Estructura del proyecto

```
├── contracts/
│   └── ContratoAlquiler.sol      # Contrato inteligente Solidity
├── scripts/
│   ├── deploy.js                 # Deploy a local / Sepolia
│   ├── setupLocal.js             # Setup completo Hardhat local
│   ├── checkWallet.js            # Ver saldo wallet
│   └── generateToken.js          # Generar JWT de prueba
├── src/
│   ├── app.js                    # Bootstrap Express + Apollo
│   ├── graphql/
│   │   ├── typeDefs.js           # Schema GraphQL
│   │   ├── resolvers.js          # Resolvers
│   │   └── context.js            # Auth JWT por request
│   ├── services/
│   │   ├── contractService.js    # Lógica de negocio principal
│   │   ├── blockchainService.js  # Interacción Ethereum + circuit breaker
│   │   ├── ipfsService.js        # Upload/download Pinata
│   │   ├── hashService.js        # SHA-256
│   │   └── queueService.js       # Cola Bull reintentos
│   ├── models/Contract.js        # Modelo Sequelize
│   ├── jobs/retryFailedTx.js     # Worker reintentos blockchain
│   └── config/                   # DB, Redis, Pinata, Blockchain, Swagger
├── migrations/                   # SQL PostgreSQL
├── .env.example
├── PRUEBAS.md                    # Guía de pruebas (Postman, curl, Sandbox)
└── README.md
```

---

## Instalación y arranque

### Requisitos

- Node.js 20+
- PostgreSQL
- Redis
- Cuenta Pinata (JWT)
- Para blockchain local: Hardhat (incluido en el proyecto)

### 1. Instalar dependencias

```bash
npm install
npm run compile
```

### 2. Configurar `.env`

Copia `.env.example` → `.env` y completa:

```env
JWT_SECRET=...
PINATA_JWT=...
PINATA_GATEWAY=tu-gateway.mypinata.cloud

DB_HOST=localhost
DB_NAME=blockchain_db
DB_USER=postgres
DB_PASSWORD=...

REDIS_HOST=localhost

# Blockchain local (después de setup:local)
RPC_URL=http://127.0.0.1:8545
PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
CONTRACT_ADDRESS=0x...
CHAIN_ID=31337
```

### 3. Base de datos

```bash
psql -U postgres -d blockchain_db -f migrations/001_create_contracts_table.sql
# Si migraste desde S3:
psql -U postgres -d blockchain_db -f migrations/002_s3_to_ipfs.sql
```

### 4. Blockchain local (desarrollo)

```bash
# Terminal 1
npm run node:local

# Terminal 2
npm run setup:local

# Terminal 3
npm run dev
```

### 5. Verificar

- Health: `http://localhost:3005/health`
- GraphQL: `http://localhost:3005/graphql`
- Swagger: `http://localhost:3005/api-docs`

---

## Scripts disponibles

| Comando | Descripción |
|---------|-------------|
| `npm run dev` | Servidor con nodemon |
| `npm run start` | Servidor producción |
| `npm run token` | Generar JWT de prueba |
| `npm run node:local` | Nodo Hardhat local |
| `npm run setup:local` | Deploy contrato + sync `.env` |
| `npm run deploy:sepolia` | Deploy en Sepolia testnet |
| `npm run check:wallet` | Ver saldo wallet |
| `npm run compile` | Compilar contrato Solidity |

---

## Resiliencia y consistencia

- **Circuit Breaker:** si el RPC de Ethereum no responde, no bloquea todo el servicio; encola para reintento.
- **Cola Bull:** reintentos exponenciales (5s, 10s, 20s…) hasta 5 intentos.
- **Consistencia eventual:** PostgreSQL es la fuente rápida; blockchain es la fuente final para verificación.
- **Idempotencia:** antes de reintentar, verifica si el contrato ya existe on-chain.
- **Validación al arranque:** comprueba que `RPC_URL`, `CHAIN_ID` y `CONTRACT_ADDRESS` apunten a la misma red.

---

## Pruebas

Ver **[PRUEBAS.md](./PRUEBAS.md)** para ejemplos detallados en Postman, curl y Apollo Sandbox.

---

## Licencia

ISC
