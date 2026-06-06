const jwt = require("jsonwebtoken");
const { StatusCodes } = require("http-status-codes");

function authMiddleware(req, res, next) {
  const authHeader = req.headers["authorization"];
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(StatusCodes.UNAUTHORIZED).json({
      error: "UNAUTHORIZED",
      message: "Token de autorizacion requerido"
    });
  }

  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, process.env?.JWT_SECRET || "");
    req.service = decoded;
    next();
  } catch {
    return res.status(StatusCodes.FORBIDDEN).json({
      error: "FORBIDDEN",
      message: "Token invalido o expirado"
    });
  }
}

module.exports = authMiddleware;
