const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

function loadContractAbi() {
  const artifactPath = path.join(
    __dirname,
    "../../artifacts/contracts/ContratoAlquiler.sol/ContratoAlquiler.json"
  );

  if (fs.existsSync(artifactPath)) {
    return require(artifactPath).abi;
  }

  return require("./contractAbi.json");
}

let provider;
let wallet;
let contract;

function normalizePrivateKey(key) {
  if (!key) return key;
  return key.startsWith("0x") ? key : `0x${key}`;
}

async function connectBlockchain() {
  try {
    const contractAddress = process.env.CONTRACT_ADDRESS.trim();
    const CONTRACT_ABI = loadContractAbi();
    provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
    await provider.getNetwork();

    wallet = new ethers.Wallet(normalizePrivateKey(process.env.PRIVATE_KEY), provider);
    contract = new ethers.Contract(contractAddress, CONTRACT_ABI, wallet);

    console.log("Wallet:", wallet.address);
    const network = await provider.getNetwork();
    console.log(`Blockchain conectado: red ${network.name} (chainId: ${network.chainId})`);
  } catch (err) {
    console.error("Error conectando blockchain:", err.message);
    throw err;
  }
}

function getContract() {
  return contract;
}

function getProvider() {
  return provider;
}

function getWallet() {
  return wallet;
}

module.exports = { connectBlockchain, getContract, getProvider, getWallet };
