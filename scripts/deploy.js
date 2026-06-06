const hre = require("hardhat");
const { updateEnvVars } = require("./envUtils");

const HARDHAT_ACCOUNT_0 =
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

const NETWORK_ENV = {
  localhost: {
    RPC_URL: "http://127.0.0.1:8545",
    CHAIN_ID: "31337",
    PRIVATE_KEY: HARDHAT_ACCOUNT_0,
    TX_CONFIRMATIONS: "1"
  },
  sepolia: {
    CHAIN_ID: "11155111"
  }
};

async function main() {
  const networkName = hre.network.name;
  const [signer] = await hre.ethers.getSigners();
  const balance = await hre.ethers.provider.getBalance(signer.address);

  console.log("Red:", networkName);
  console.log("Wallet:", signer.address);
  console.log("Saldo:", hre.ethers.formatEther(balance), "ETH");

  if (networkName !== "localhost" && balance === 0n) {
    console.error("\nSin saldo en Sepolia. Obtén ETH gratis en:");
    console.error("  https://www.alchemy.com/faucets/ethereum-sepolia");
    console.error(`  Envia a: ${signer.address}`);
    process.exit(1);
  }

  console.log("\nDesplegando ContratoAlquiler...");
  const ContratoAlquiler = await hre.ethers.getContractFactory("ContratoAlquiler");
  const contrato = await ContratoAlquiler.deploy();
  await contrato.waitForDeployment();

  const address = await contrato.getAddress();
  const networkConfig = NETWORK_ENV[networkName] || {};

  updateEnvVars({
    CONTRACT_ADDRESS: address,
    ...networkConfig
  });

  console.log(`\nContrato desplegado en: ${address}`);

  if (networkName === "localhost") {
    console.log("Red local configurada en .env (RPC_URL, CHAIN_ID, PRIVATE_KEY, CONTRACT_ADDRESS)");
  } else {
    console.log(`Ver en Etherscan: https://sepolia.etherscan.io/address/${address}`);
    console.log("CONTRACT_ADDRESS y CHAIN_ID actualizados en .env");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
