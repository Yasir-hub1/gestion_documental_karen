const jwt = require("jsonwebtoken");
const { GraphQLError } = require("graphql");

async function buildContext({ req }) {
  const authHeader = req.headers.authorization || req.headers.Authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    return { user: null };
  }

  const token = authHeader.split(" ")[1];

  try {
    const user = jwt.verify(token, process.env.JWT_SECRET);
    return { user };
  } catch {
    throw new GraphQLError("Token invalido o expirado", {
      extensions: { code: "FORBIDDEN", httpStatus: 403 }
    });
  }
}

module.exports = { buildContext };
