const swaggerJsdoc = require("swagger-jsdoc");

const options = {
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Blockchain Service API",
      version: "1.0.0",
      description:
        "Microservicio Blockchain para el Sistema Rent a Car. Registra hashes SHA-256 de contratos en Ethereum, almacena PDFs en IPFS (Pinata) y mantiene consistencia eventual en PostgreSQL."
    },
    servers: [
      {
        url: `http://localhost:${process.env.PORT || 3005}`,
        description: "Servidor local"
      }
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: "JWT compartido entre microservicios (JWT_SECRET)"
        }
      },
      schemas: {
        Error: {
          type: "object",
          properties: {
            error: { type: "string" },
            message: { type: "string" }
          }
        },
        HealthCheck: {
          type: "object",
          properties: {
            service: { type: "string", example: "blockchain-service" },
            timestamp: { type: "string", format: "date-time" },
            status: { type: "string", enum: ["ok", "degraded"] },
            components: {
              type: "object",
              properties: {
                database: { type: "object" },
                cache: { type: "object" },
                blockchain: { type: "object" }
              }
            }
          }
        },
        ContractRegisterResponse: {
          type: "object",
          properties: {
            message: { type: "string" },
            data: {
              type: "object",
              properties: {
                contratoId: { type: "string", format: "uuid" },
                hashDocumento: { type: "string", minLength: 64, maxLength: 64 },
                ipfsCid: { type: "string", description: "CID del documento en IPFS" },
                ipfsUrl: { type: "string", format: "uri", description: "URL del gateway Pinata" },
                downloadUrl: { type: "string", format: "uri", description: "Alias de ipfsUrl" },
                txHash: { type: "string", nullable: true },
                blockNumber: { type: "integer", nullable: true },
                status: {
                  type: "string",
                  enum: ["CONFIRMED", "PENDING_BLOCKCHAIN"]
                }
              }
            }
          }
        },
        ContractDetail: {
          type: "object",
          properties: {
            contratoId: { type: "string", format: "uuid" },
            hashDocumento: { type: "string" },
            status: {
              type: "string",
              enum: [
                "PENDING_BLOCKCHAIN",
                "CONFIRMED",
                "FAILED",
                "VERIFIED_OK",
                "VERIFIED_TAMPERED"
              ]
            },
            txHash: { type: "string", nullable: true },
            blockNumber: { type: "integer", nullable: true },
            clienteId: { type: "string" },
            vehiculoId: { type: "string" },
            reservaId: { type: "string" },
            downloadUrl: { type: "string" },
            registradoEn: { type: "string", format: "date-time", nullable: true },
            creadoEn: { type: "string", format: "date-time" }
          }
        },
        VerifyResponse: {
          type: "object",
          properties: {
            message: { type: "string" },
            data: {
              type: "object",
              properties: {
                contratoId: { type: "string" },
                integro: { type: "boolean" },
                fuente: { type: "string", enum: ["cache", "database", "blockchain"] },
                hashDocumento: { type: "string" },
                txHash: { type: "string", nullable: true },
                registradoEn: { type: "string", format: "date-time", nullable: true },
                verificadoEn: { type: "string", format: "date-time" }
              }
            }
          }
        },
        Pagination: {
          type: "object",
          properties: {
            total: { type: "integer" },
            page: { type: "integer" },
            limit: { type: "integer" },
            totalPages: { type: "integer" }
          }
        }
      }
    },
    paths: {
      "/health": {
        get: {
          tags: ["Health"],
          summary: "Estado del microservicio y dependencias",
          description: "Verifica PostgreSQL, Redis y conexion blockchain",
          responses: {
            200: {
              description: "Servicio operativo",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthCheck" }
                }
              }
            },
            503: {
              description: "Servicio degradado",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/HealthCheck" }
                }
              }
            }
          }
        }
      },
      "/api/contracts/register": {
        post: {
          tags: ["Contracts"],
          summary: "Registrar contrato PDF en IPFS y blockchain",
          security: [{ bearerAuth: [] }],
          requestBody: {
            required: true,
            content: {
              "multipart/form-data": {
                schema: {
                  type: "object",
                  required: ["pdf", "contratoId", "clienteId", "vehiculoId", "reservaId"],
                  properties: {
                    pdf: { type: "string", format: "binary", description: "Archivo PDF (max 20MB)" },
                    contratoId: { type: "string", format: "uuid" },
                    clienteId: { type: "string" },
                    vehiculoId: { type: "string" },
                    reservaId: { type: "string" }
                  }
                }
              }
            }
          },
          responses: {
            201: {
              description: "Contrato registrado",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ContractRegisterResponse" }
                }
              }
            },
            401: { description: "No autorizado", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
            409: { description: "Contrato ya registrado", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
          }
        }
      },
      "/api/contracts": {
        get: {
          tags: ["Contracts"],
          summary: "Listar contratos con filtros y paginacion",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "clienteId", in: "query", schema: { type: "string" } },
            { name: "reservaId", in: "query", schema: { type: "string" } },
            { name: "page", in: "query", schema: { type: "integer", default: 1 } },
            { name: "limit", in: "query", schema: { type: "integer", default: 10 } }
          ],
          responses: {
            200: {
              description: "Lista de contratos",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { type: "array", items: { $ref: "#/components/schemas/ContractDetail" } },
                      pagination: { $ref: "#/components/schemas/Pagination" }
                    }
                  }
                }
              }
            }
          }
        }
      },
      "/api/contracts/pending": {
        get: {
          tags: ["Contracts"],
          summary: "Contratos pendientes de confirmar en blockchain",
          security: [{ bearerAuth: [] }],
          responses: {
            200: {
              description: "Contratos pendientes o fallidos",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { type: "array", items: { $ref: "#/components/schemas/ContractDetail" } },
                      total: { type: "integer" }
                    }
                  }
                }
              }
            }
          }
        }
      },
      "/api/contracts/{contratoId}": {
        get: {
          tags: ["Contracts"],
          summary: "Obtener detalle de un contrato",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "contratoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            { name: "includeBlockchain", in: "query", schema: { type: "boolean", default: false } }
          ],
          responses: {
            200: {
              description: "Detalle del contrato",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      data: { $ref: "#/components/schemas/ContractDetail" }
                    }
                  }
                }
              }
            },
            404: { description: "No encontrado", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
          }
        }
      },
      "/api/contracts/{contratoId}/verify": {
        get: {
          tags: ["Contracts"],
          summary: "Verificar integridad del documento",
          security: [{ bearerAuth: [] }],
          parameters: [
            { name: "contratoId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
            { name: "recalculate", in: "query", schema: { type: "boolean", default: false }, description: "Descargar PDF de IPFS y recalcular hash" }
          ],
          responses: {
            200: {
              description: "Documento integro",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/VerifyResponse" }
                }
              }
            },
            409: {
              description: "Documento alterado",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/VerifyResponse" }
                }
              }
            },
            404: { description: "No encontrado", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }
          }
        }
      }
    }
  },
  apis: []
};

const swaggerSpec = swaggerJsdoc(options);

module.exports = swaggerSpec;
