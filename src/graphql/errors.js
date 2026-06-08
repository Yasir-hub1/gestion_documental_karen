const { GraphQLError } = require("graphql");
const { AppError } = require("../services/contractService");

function formatGraphQLError(formattedError, error) {
  const original = error.originalError || error;

  if (original instanceof AppError) {
    return {
      message: original.message,
      locations: formattedError.locations,
      path: formattedError.path,
      extensions: {
        code: original.code,
        httpStatus: original.httpStatus
      }
    };
  }

  return formattedError;
}

function toGraphQLError(err) {
  if (err instanceof GraphQLError) return err;

  if (err instanceof AppError) {
    return new GraphQLError(err.message, {
      extensions: { code: err.code, httpStatus: err.httpStatus }
    });
  }

  return new GraphQLError(err.message || "Error interno del servidor", {
    extensions: { code: "INTERNAL_ERROR", httpStatus: 500 }
  });
}

module.exports = { formatGraphQLError, toGraphQLError };
