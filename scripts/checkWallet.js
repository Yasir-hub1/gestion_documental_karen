const { ethers } = require("ethers");
require("dotenv").config();

function normalizePrivateKey(key) {
  if (!key) return key;
  return key.startsWith("0x") ? key : `0x${key}`;
}

async function main() {
  const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
  const wallet = new ethers.Wallet(normalizePrivateKey(process.env.PRIVATE_KEY), provider);

  const network = await provider.getNetwork();
  const balance = await provider.getBalance(wallet.address);

  console.log("Red:", network.name, `(chainId: ${network.chainId})`);
  console.log("Wallet:", wallet.address);
  console.log("Saldo:", ethers.formatEther(balance), "ETH");

  const minRequired = ethers.parseEther("0.001");
  if (balance < minRequired) {
    console.log("\nSaldo insuficiente para desplegar el contrato.");
    console.log("Obtén ETH de prueba en Sepolia (gratis):");
    console.log("  - https://sepoliafaucet.com");
    console.log("  - https://www.alchemy.com/faucets/ethereum-sepolia");
    console.log("  - https://faucet.quicknode.com/ethereum/sepolia");
    console.log(`\nEnvía ETH a: ${wallet.address}`);
    process.exit(1);
  }

  console.log("\nSaldo OK. Puedes desplegar con: npm run deploy:sepolia");
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exit(1);
});
