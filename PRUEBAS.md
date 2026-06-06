# Guia de pruebas — Blockchain Service

Servicio en `http://localhost:3005` · Swagger: `http://localhost:3005/api-docs`

---

## Por que sale `UNAUTHORIZED`

Todos los endpoints bajo `/api/contracts` exigen un **JWT** en el header:

```
Authorization: Bearer <token>
```

Sin ese header (o con token invalido) la API responde:

```json
{ "error": "UNAUTHORIZED", "message": "Token de autorizacion requerido" }
```

El unico endpoint **sin auth** es `GET /health`.

---

## Paso 0 — Servicios activos

Antes de probar, verifica que esten corriendo:

| Servicio | Comando |
|----------|---------|
| Hardhat (blockchain local) | `npm run node:local` |
| API | `npm run dev` |
| PostgreSQL | corriendo en puerto 5432 |
| Redis | corriendo en puerto 6379 |

Comprueba salud:

```bash
curl http://localhost:3005/health
```

---

## Paso 1 — Generar token JWT

El token debe firmarse con el mismo `JWT_SECRET` de tu `.env`.

```bash
npm run token
```

Copia el token que imprime. Ejemplo de uso:

```
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

> En **Swagger** (`/api-docs`): clic en **Authorize** → pega el token (sin la palabra `Bearer`).

---

## Paso 2 — Flujo completo de prueba

### 2.1 Registrar un contrato (PDF → S3 → blockchain)

Necesitas un archivo PDF. Puedes usar cualquiera, por ejemplo `contrato.pdf`.

```bash
TOKEN=$(npm run token --silent 2>/dev/null | tail -1)

curl -X POST http://localhost:3005/api/contracts/register \
  -H "Authorization: Bearer $TOKEN" \
  -F "pdf=@contrato.pdf" \
  -F "contratoId=550e8400-e29b-41d4-a716-446655440001" \
  -F "clienteId=cliente_001" \
  -F "vehiculoId=vehiculo_001" \
  -F "reservaId=reserva_001"
```

**Respuesta esperada (201):**

```json
{
  "message": "Contrato registrado exitosamente",
  "data": {
    "contratoId": "550e8400-e29b-41d4-a716-446655440001",
    "hashDocumento": "a3f5d2...",
    "status": "CONFIRMED",
    "txHash": "0x...",
    "downloadUrl": "https://..."
  }
}
```

Estados posibles:
- `CONFIRMED` — registrado en blockchain
- `PENDING_BLOCKCHAIN` — guardado en DB, reintento en cola

> **Nota S3:** el registro sube el PDF a AWS. Si las credenciales S3 del `.env` no son validas, este paso fallara. Para pruebas solo de blockchain/DB puedes usar credenciales AWS reales o un bucket de prueba.

---

### 2.2 Consultar un contrato

```bash
curl http://localhost:3005/api/contracts/550e8400-e29b-41d4-a716-446655440001 \
  -H "Authorization: Bearer $TOKEN"
```

Con datos de blockchain:

```bash
curl "http://localhost:3005/api/contracts/550e8400-e29b-41d4-a716-446655440001?includeBlockchain=true" \
  -H "Authorization: Bearer $TOKEN"
```

---

### 2.3 Verificar integridad del documento

```bash
curl http://localhost:3005/api/contracts/550e8400-e29b-41d4-a716-446655440001/verify \
  -H "Authorization: Bearer $TOKEN"
```

Recalcular hash descargando el PDF de S3:

```bash
curl "http://localhost:3005/api/contracts/550e8400-e29b-41d4-a716-446655440001/verify?recalculate=true" \
  -H "Authorization: Bearer $TOKEN"
```

- **200** → documento integro (`integro: true`)
- **409** → hash no coincide (`integro: false`)

---

### 2.4 Listar contratos

```bash
curl "http://localhost:3005/api/contracts?page=1&limit=10" \
  -H "Authorization: Bearer $TOKEN"
```

Filtrar por estado:

```bash
curl "http://localhost:3005/api/contracts?status=CONFIRMED" \
  -H "Authorization: Bearer $TOKEN"
```

---

### 2.5 Ver pendientes de blockchain

```bash
curl http://localhost:3005/api/contracts/pending \
  -H "Authorization: Bearer $TOKEN"
```

---

## Probar con Postman

1. **Authorization** → Type: `Bearer Token` → pegar el token de `npm run token`
2. **POST** `/api/contracts/register` → Body → `form-data`:
   - `pdf` → File
   - `contratoId` → UUID (genera uno nuevo en cada prueba)
   - `clienteId` → texto (no `clientId`)
3. **GET** `/api/contracts/:contratoId/verify` con el mismo token

---

## Errores comunes

| Error | Causa | Solucion |
|-------|-------|----------|
| `UNAUTHORIZED` | Falta header `Authorization` | `npm run token` y agregar `Bearer ...` |
| `FORBIDDEN` | Token expirado o `JWT_SECRET` distinto | Regenerar token con el `.env` actual |
| `ALREADY_EXISTS` | Mismo `contratoId` registrado | Usar un UUID nuevo |
| `VALIDATION_ERROR` | `contratoId` no es UUID valido | Usar formato `550e8400-e29b-41d4-a716-446655440000` |
| Error S3 / AWS | Credenciales o bucket invalidos | Configurar `AWS_*` y `S3_BUCKET_CONTRACTS` |
| Blockchain falla | Hardhat node apagado | `npm run node:local` + `npm run deploy:local` |

---

## Orden recomendado del flujo real

```
1. npm run node:local          (terminal 1)
2. npm run deploy:local        (una vez, actualiza CONTRACT_ADDRESS)
3. npm run dev                 (terminal 2)
4. npm run token               → copiar JWT
5. POST /api/contracts/register (PDF + UUID)
6. GET  /api/contracts/:id/verify
7. GET  /api/contracts/:id?includeBlockchain=true
```

Cada registro nuevo debe usar un **`contratoId` UUID distinto**.
