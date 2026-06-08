require("dotenv").config();
const http = require("http");
const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const swaggerUi = require("swagger-ui-express");
const { validateEnv } = require("./config/env");
const { connectDB, sequelize } = require("./config/database");
const { connectBlockchain } = require("./config/blockchain");
const { connectRedis } = require("./config/redis");
const swaggerSpec = require("./config/swagger");
const { mountGraphQL } = require("./graphql");
const { healthCheck } = require("./controllers/healthController");
const errorHandler = require("./middlewares/errorHandler");

require("./jobs/retryFailedTx");

async function bootstrap() {
  validateEnv();

  const app = express();
  const httpServer = http.createServer(app);

  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: process.env.ALLOWED_ORIGINS?.split(",") || "*" }));

  app.use(
    rateLimit({
      windowMs: 60 * 1000,
      max: parseInt(process.env.RATE_LIMIT_MAX) || 60,
      message: { error: "RATE_LIMIT", message: "Demasiadas peticiones" }
    })
  );

  app.use(express.json({ limit: "25mb" }));
  app.use(morgan("combined"));

  app.get("/health", healthCheck);
  app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.get("/api-docs.json", (req, res) => res.json(swaggerSpec));

  await connectDB();
  await sequelize.sync({ alter: process.env.NODE_ENV === "development" });
  await connectBlockchain();
  await connectRedis();

  await mountGraphQL(app);

  app.use((req, res) => res.status(404).json({ error: "NOT_FOUND" }));
  app.use(errorHandler);

  const PORT = parseInt(process.env.PORT) || 3005;
  httpServer.listen(PORT, () => {
    console.log(`Blockchain Service corriendo en puerto ${PORT}`);
    console.log(`Entorno: ${process.env.NODE_ENV}`);
    console.log(`GraphQL:   http://localhost:${PORT}/graphql`);
    console.log(`Swagger:   http://localhost:${PORT}/api-docs`);
  });
}

bootstrap().catch((err) => {
  console.error("Error fatal al iniciar:", err);
  process.exit(1);
});
