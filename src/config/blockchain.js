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
  const contractAddress = process.env.CONTRACT_ADDRESS.trim();
  const expectedChainId = process.env.CHAIN_ID
    ? BigInt(process.env.CHAIN_ID)
    : null;

  const CONTRACT_ABI = loadContractAbi();
  provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
  const network = await provider.getNetwork();

  if (expectedChainId && network.chainId !== expectedChainId) {
    throw new Error(
      `CHAIN_ID mismatch: .env=${expectedChainId} pero RPC=${network.chainId} (${network.name}). ` +
        "Local usa CHAIN_ID=31337 + RPC_URL=http://127.0.0.1:8545. Sepolia usa CHAIN_ID=11155111."
    );
  }

  const bytecode = await provider.getCode(contractAddress);
  if (!bytecode || bytecode === "0x") {
    throw new Error(
      `No hay contrato en ${contractAddress} en ${network.name} (chainId ${network.chainId}). ` +
        "Despliega en la misma red que RPC_URL: npm run setup:local (local) o npm run deploy:sepolia (testnet)."
    );
  }

  wallet = new ethers.Wallet(normalizePrivateKey(process.env.PRIVATE_KEY), provider);
  contract = new ethers.Contract(contractAddress, CONTRACT_ABI, wallet);

  const owner = await contract.owner();
  console.log("Wallet:", wallet.address);
  console.log(`Blockchain conectado: red ${network.name} (chainId: ${network.chainId})`);
  console.log(`Contrato verificado: ${contractAddress} (owner: ${owner})`);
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
