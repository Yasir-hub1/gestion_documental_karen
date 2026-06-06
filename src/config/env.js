const required = [
  "JWT_SECRET",
  "RPC_URL",
  "PRIVATE_KEY",
  "CONTRACT_ADDRESS",
  "DB_HOST",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "REDIS_HOST",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "S3_BUCKET_CONTRACTS"
];

const ETH_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/;

function validateEnv() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Variables de entorno faltantes: ${missing.join(", ")}`);
  }

  const contractAddress = process.env.CONTRACT_ADDRESS.trim();
  if (!ETH_ADDRESS_REGEX.test(contractAddress)) {
    throw new Error(
      `CONTRACT_ADDRESS invalido: "${contractAddress}". Debe ser una direccion Ethereum (0x + 40 caracteres hex). ` +
        "Despliega el contrato con: npm run deploy:sepolia"
    );
  }
}

module.exports = { validateEnv };
