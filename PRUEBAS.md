# Guia de pruebas — Blockchain Service (GraphQL)

Servicio en `http://localhost:3005`

| Recurso | URL |
|---------|-----|
| GraphQL API | `POST /graphql` |
| Apollo Sandbox | `GET /graphql` |
| Swagger (health + docs) | `/api-docs` |
| Health REST | `GET /health` |

---

## Autenticacion

Todas las operaciones GraphQL requieren JWT:

```bash
npm run token
```

Header en cada request:
```
Authorization: Bearer <token>
```

En **Apollo Sandbox** (`/graphql`): pestaña Headers → `{"Authorization":"Bearer <token>"}`

---

## Mutations

### Registrar contrato

El PDF se envia como **base64** en `pdfBase64`.

```bash
# Generar base64 del PDF (macOS/Linux)
PDF_B64=$(base64 -i contrato.pdf)

curl -X POST http://localhost:3005/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{
    \"query\": \"mutation(\$input: RegisterContractInput!) { registerContract(input: \$input) { message contract { contratoId hashDocumento ipfsCid ipfsUrl downloadUrl status txHash blockNumber } } }\",
    \"variables\": {
      \"input\": {
        \"contratoId\": \"550e8400-e29b-41d4-a716-446655440010\",
        \"clienteId\": \"cliente_001\",
        \"vehiculoId\": \"vehiculo_001\",
        \"reservaId\": \"reserva_001\",
        \"pdfBase64\": \"$PDF_B64\"
      }
    }
  }"
```

### Verificar integridad

```graphql
mutation {
  verifyContract(contratoId: "550e8400-e29b-41d4-a716-446655440010", recalculate: false) {
    message
    integro
    fuente
    hashDocumento
    txHash
    verificadoEn
  }
}
```

---

## Queries

### Obtener contrato

```graphql
query {
  contract(contratoId: "550e8400-e29b-41d4-a716-446655440010", includeBlockchain: true) {
    contratoId
    hashDocumento
    ipfsCid
    downloadUrl
    status
    txHash
    clienteId
    vehiculoId
    reservaId
    blockchain {
      hashDocumento
      registradoPor
      red
    }
  }
}
```

### Listar contratos

```graphql
query {
  contracts(filter: { status: CONFIRMED }, page: 1, limit: 10) {
    nodes {
      contratoId
      status
      ipfsCid
      downloadUrl
    }
    pagination {
      total
      page
      totalPages
    }
  }
}
```

### Pendientes blockchain

```graphql
query {
  pendingContracts {
    contratoId
    status
    retryCount
    lastError
  }
}
```

---

## Errores GraphQL

Los errores incluyen `extensions.code`:

| code | Causa |
|------|-------|
| `UNAUTHORIZED` | Falta JWT |
| `FORBIDDEN` | JWT invalido |
| `VALIDATION_ERROR` | UUID invalido o PDF incorrecto |
| `ALREADY_EXISTS` | contratoId duplicado |
| `NOT_FOUND` | Contrato no existe |
| `IPFS_ERROR` | Fallo Pinata |
| `BLOCKCHAIN_CONFIG_ERROR` | RPC/CONTRACT_ADDRESS incorrectos |

---

## Flujo local recomendado

```bash
npm run node:local      # terminal 1
npm run setup:local     # terminal 2
npm run dev             # terminal 3
npm run token           # copiar JWT
```

Abrir `http://localhost:3005/graphql` → Apollo Sandbox con el token en Headers.

---

## Pruebas en Postman

### 1. Health check (sin token)

| Campo | Valor |
|-------|-------|
| Method | `GET` |
| URL | `http://localhost:3005/health` |

---

### 2. Configurar GraphQL en Postman

1. **New** → **HTTP Request**
2. Method: **`POST`**
3. URL: **`http://localhost:3005/graphql`**
4. Pestaña **Headers**:

| Key | Value |
|-----|-------|
| `Content-Type` | `application/json` |
| `Authorization` | `Bearer <pega_aqui_el_token_de_npm_run_token>` |

5. Pestaña **Body** → **raw** → **JSON**

Postman envia GraphQL asi:

```json
{
  "query": "query { ... } o mutation { ... }",
  "variables": { }
}
```

> Tip: tambien puedes usar **Body → GraphQL** en Postman (si tu version lo tiene). URL `http://localhost:3005/graphql` y el mismo header `Authorization`.

---

### 3. Registrar contrato (mutation)

**Paso A — convertir PDF a base64** (terminal):

```bash
base64 -i contrato.pdf | tr -d '\n' > pdf.b64.txt
```

Copia el contenido de `pdf.b64.txt`.

**Paso B — Body en Postman (raw JSON):**

```json
{
  "query": "mutation Register($input: RegisterContractInput!) { registerContract(input: $input) { message contract { contratoId hashDocumento ipfsCid ipfsUrl downloadUrl status txHash blockNumber } } }",
  "variables": {
    "input": {
      "contratoId": "550e8400-e29b-41d4-a716-446655440010",
      "clienteId": "cliente_001",
      "vehiculoId": "vehiculo_001",
      "reservaId": "reserva_001",
      "pdfBase64": "PEGA_AQUI_EL_BASE64_SIN_SALTOS_DE_LINEA"
    }
  }
}
```

Usa un **UUID nuevo** en cada prueba. Click **Send**.

Respuesta esperada (`200`):

```json
{
  "data": {
    "registerContract": {
      "message": "Contrato registrado exitosamente",
      "contract": {
        "contratoId": "550e8400-...",
        "status": "CONFIRMED",
        "ipfsCid": "Qm...",
        "txHash": "0x..."
      }
    }
  }
}
```

---

### 4. Consultar contrato (query)

Body → raw JSON:

```json
{
  "query": "query GetContract($id: ID!) { contract(contratoId: $id, includeBlockchain: true) { contratoId hashDocumento ipfsCid downloadUrl status txHash clienteId blockchain { hashDocumento registradoPor red } } }",
  "variables": {
    "id": "550e8400-e29b-41d4-a716-446655440010"
  }
}
```

---

### 5. Verificar integridad (mutation)

```json
{
  "query": "mutation Verify($id: ID!) { verifyContract(contratoId: $id, recalculate: false) { message integro fuente hashDocumento txHash verificadoEn } }",
  "variables": {
    "id": "550e8400-e29b-41d4-a716-446655440010"
  }
}
```

---

### 6. Listar contratos (query)

```json
{
  "query": "query List { contracts(filter: { status: CONFIRMED }, page: 1, limit: 10) { nodes { contratoId status ipfsCid downloadUrl } pagination { total page totalPages } } }"
}
```

---

### 7. Pendientes blockchain (query)

```json
{
  "query": "query Pending { pendingContracts { contratoId status retryCount lastError } }"
}
```

---

### Errores comunes en Postman

| Problema | Solucion |
|----------|----------|
| `"Token de autorizacion requerido"` | Agregar header `Authorization: Bearer ...` |
| `"pdfBase64 invalido"` | Base64 sin saltos de linea; debe empezar con `%PDF` al decodificar |
| `"ALREADY_EXISTS"` | Cambiar `contratoId` por un UUID nuevo |
| Request colgado | Verificar `npm run node:local` activo y `npm run setup:local` ejecutado |
| `"errors"` en respuesta GraphQL | Revisar `errors[0].extensions.code` y el mensaje |

