const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

function updateEnvContractAddress(address) {
  const envPath = path.join(__dirname, "../.env");
  let content = fs.readFileSync(envPath, "utf8");

  if (/^CONTRACT_ADDRESS=.*/m.test(content)) {
    content = content.replace(/^CONTRACT_ADDRESS=.*/m, `CONTRACT_ADDRESS=${address}`);
  } else {
    content += `\nCONTRACT_ADDRESS=${address}\n`;
  }

  fs.writeFileSync(envPath, content);
  console.log("CONTRACT_ADDRESS actualizado en .env");
}

async function main() {
  const [signer] = await hre.ethers.getSigners();
  const balance = await hre.ethers.provider.getBalance(signer.address);

  console.log("Red:", hre.network.name);
  console.log("Wallet:", signer.address);
  console.log("Saldo:", hre.ethers.formatEther(balance), "ETH");

  if (balance === 0n) {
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
  console.log(`\nContrato desplegado en: ${address}`);
  console.log(`Ver en Etherscan: https://sepolia.etherscan.io/address/${address}`);

  updateEnvContractAddress(address);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
