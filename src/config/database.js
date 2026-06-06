const { Sequelize } = require("sequelize");

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT) || 5432,
    dialect: "postgres",
    logging: process.env.NODE_ENV === "development" ? console.log : false,
    pool: {
      max: parseInt(process.env.DB_POOL_MAX) || 10,
      min: parseInt(process.env.DB_POOL_MIN) || 2,
      acquire: 30000,
      idle: 10000
    },
    retry: {
      max: 3,
      match: [/SequelizeConnectionError/, /SequelizeConnectionRefusedError/]
    }
  }
);

async function connectDB() {
  let retries = 5;
  while (retries > 0) {
    try {
      await sequelize.authenticate();
      console.log("PostgreSQL conectado");
      return;
    } catch (err) {
      retries--;
      console.warn(`DB no disponible. Reintentos restantes: ${retries}`);
      if (retries === 0) throw err;
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
}

module.exports = { sequelize, connectDB };
