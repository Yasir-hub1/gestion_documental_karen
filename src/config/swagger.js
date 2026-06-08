const swaggerJsdoc = require("swagger-jsdoc");

const PORT = process.env.PORT || 3005;

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Blockchain Service API",
      version: "2.0.0",
      description: `
Microservicio Blockchain — Sistema Rent a Car.

## API GraphQL (principal)
- **Endpoint:** \`POST /graphql\`
- **Playground:** \`GET /graphql\` (Apollo Sandbox)
- **Auth:** header \`Authorization: Bearer <JWT>\`

### Queries
| Operacion | Descripcion |
|-----------|-------------|
| \`contract(contratoId, includeBlockchain)\` | Detalle de contrato |
| \`contracts(filter, page, limit)\` | Lista paginada |
| \`pendingContracts\` | Pendientes en blockchain |

### Mutations
| Operacion | Descripcion |
|-----------|-------------|
| \`registerContract(input)\` | PDF base64 → IPFS + blockchain |
| \`verifyContract(contratoId, recalculate)\` | Verificar integridad |

Generar JWT: \`npm run token\`
      `
    },
    servers: [{ url: `http://localhost:${PORT}`, description: "Local" }],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT"
        }
      },
      schemas: {
        HealthCheck: {
          type: "object",
          properties: {
            service: { type: "string" },
            timestamp: { type: "string", format: "date-time" },
            status: { type: "string", enum: ["ok", "degraded"] },
            components: { type: "object" }
          }
        },
        GraphQLRequest: {
          type: "object",
          required: ["query"],
          properties: {
            query: { type: "string", description: "Query o mutation GraphQL" },
            variables: { type: "object", description: "Variables de la operacion" },
            operationName: { type: "string" }
          },
          example: {
            query: `mutation Register($input: RegisterContractInput!) {
  registerContract(input: $input) {
    message
    contract { contratoId ipfsCid status txHash downloadUrl }
  }
}`,
            variables: {
              input: {
                contratoId: "550e8400-e29b-41d4-a716-446655440000",
                clienteId: "cliente_001",
                vehiculoId: "vehiculo_001",
                reservaId: "reserva_001",
                pdfBase64: "<PDF_EN_BASE64>"
              }
            }
          }
        },
        ContractStatus: {
          type: "string",
          enum: [
            "PENDING_BLOCKCHAIN",
            "CONFIRMED",
            "FAILED",
            "VERIFIED_OK",
            "VERIFIED_TAMPERED"
          ]
        },
        Contract: {
          type: "object",
          properties: {
            id: { type: "string", format: "uuid" },
            contratoId: { type: "string", format: "uuid" },
            hashDocumento: { type: "string" },
            ipfsCid: { type: "string" },
            ipfsUrl: { type: "string" },
            downloadUrl: { type: "string" },
            txHash: { type: "string", nullable: true },
            blockNumber: { type: "integer", nullable: true },
            status: { $ref: "#/components/schemas/ContractStatus" },
            clienteId: { type: "string" },
            vehiculoId: { type: "string" },
            reservaId: { type: "string" }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Sistema"],
          summary: "Health check del microservicio",
          responses: {
            200: {
              description: "OK",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthCheck" }
                }
              }
            }
          }
        }
      },
      "/graphql": {
        post: {
          tags: ["GraphQL"],
          summary: "API GraphQL — queries y mutations",
          description: "Usa Apollo Sandbox en GET /graphql o envia POST con query/mutation.",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/GraphQLRequest" }
              }
            }
          },
          responses: {
            200: { description: "Respuesta GraphQL (data o errors)" },
            401: { description: "JWT requerido" }
          }
        },
        get: {
          tags: ["GraphQL"],
          summary: "Apollo Sandbox (documentacion interactiva)",
          description: "Interfaz visual para explorar el schema y ejecutar operaciones."
        }
      }
    }
  },
  apis: []
};

module.exports = swaggerJsdoc(options);
