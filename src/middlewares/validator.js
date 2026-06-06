const { body, param, validationResult } = require("express-validator");
const { StatusCodes } = require("http-status-codes");

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      error: "VALIDATION_ERROR",
      errors: errors.array()
    });
  }
  next();
}

const registerRules = [
  body("contratoId").isUUID(4).withMessage("contratoId debe ser un UUID valido"),
  body("clienteId")
    .custom((value, { req }) => value || req.body.clientId)
    .notEmpty()
    .withMessage("clienteId requerido"),
  body("vehiculoId").notEmpty().withMessage("vehiculoId requerido"),
  body("reservaId").notEmpty().withMessage("reservaId requerido")
];

const contratoIdRule = [
  param("contratoId").isUUID().withMessage("contratoId debe ser un UUID valido")
];

module.exports = { validate, registerRules, contratoIdRule };
