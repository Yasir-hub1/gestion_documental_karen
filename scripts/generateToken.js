const jwt = require("jsonwebtoken");
require("dotenv").config();

const payload = {
  service: "gestion-documental",
  role: "microservice"
};

const token = jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: "24h" });

console.log("\nToken JWT (valido 24h):\n");
console.log(token);
console.log("\nUsalo asi:\n");
console.log(`Authorization: Bearer ${token}\n`);
