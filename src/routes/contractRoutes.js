const express = require("express");
const router = express.Router();
const ctrl = require("../controllers/contractController");
const auth = require("../middlewares/auth");
const { validate, contratoIdRule } = require("../middlewares/validator");

router.use(auth);

router.post("/register", ...ctrl.registerContract);
router.get("/pending", ctrl.getPendingContracts);
router.get("/", ctrl.listContracts);
router.get("/:contratoId", contratoIdRule, validate, ctrl.getContract);
router.get("/:contratoId/verify", contratoIdRule, validate, ctrl.verifyContract);

module.exports = router;
