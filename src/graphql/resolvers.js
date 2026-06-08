const { GraphQLDateTime } = require("graphql-scalars");
const {
  AppError,
  assertAuthenticated,
  registerContract,
  getContract,
  listContracts,
  getPendingContracts,
  verifyContract
} = require("../services/contractService");
const { toGraphQLError } = require("./errors");

function decodePdfBase64(pdfBase64) {
  try {
    const buffer = Buffer.from(pdfBase64, "base64");
    if (!buffer.length) {
      throw new AppError("PDF vacio", "VALIDATION_ERROR", 400);
    }
    const header = buffer.subarray(0, 4).toString("ascii");
    if (!header.startsWith("%PDF")) {
      throw new AppError("El archivo no es un PDF valido", "VALIDATION_ERROR", 400);
    }
    return buffer;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("pdfBase64 invalido", "VALIDATION_ERROR", 400);
  }
}

function requireAuth(context) {
  assertAuthenticated(context);
}

const resolvers = {
  DateTime: GraphQLDateTime,

  Query: {
    async contract(_parent, { contratoId, includeBlockchain }, context) {
      requireAuth(context);
      try {
        return await getContract(contratoId, includeBlockchain);
      } catch (err) {
        throw toGraphQLError(err);
      }
    },

    async contracts(_parent, { filter, page, limit }, context) {
      requireAuth(context);
      try {
        return await listContracts({
          status: filter?.status,
          clienteId: filter?.clienteId,
          reservaId: filter?.reservaId,
          page,
          limit
        });
      } catch (err) {
        throw toGraphQLError(err);
      }
    },

    async pendingContracts(_parent, _args, context) {
      requireAuth(context);
      try {
        return await getPendingContracts();
      } catch (err) {
        throw toGraphQLError(err);
      }
    }
  },

  Mutation: {
    async registerContract(_parent, { input }, context) {
      requireAuth(context);
      try {
        const pdfBuffer = decodePdfBase64(input.pdfBase64);
        return await registerContract({
          contratoId: input.contratoId,
          clienteId: input.clienteId,
          vehiculoId: input.vehiculoId,
          reservaId: input.reservaId,
          pdfBuffer
        });
      } catch (err) {
        throw toGraphQLError(err);
      }
    },

    async verifyContract(_parent, { contratoId, recalculate }, context) {
      requireAuth(context);
      try {
        return await verifyContract(contratoId, recalculate);
      } catch (err) {
        throw toGraphQLError(err);
      }
    }
  }
};

module.exports = resolvers;
