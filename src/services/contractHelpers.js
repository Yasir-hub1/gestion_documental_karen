const { getContract, getProvider } = require("../config/blockchain");

class ContractNotDeployedError extends Error {
  constructor(message) {
    super(message);
    this.name = "ContractNotDeployedError";
    this.code = "CONTRACT_NOT_DEPLOYED";
  }
}

function isBadContractDataError(err) {
  return err?.code === "BAD_DATA" || err?.message?.includes("could not decode result data");
}

async function assertContractDeployed() {
  const address = process.env.CONTRACT_ADDRESS?.trim();
  const provider = getProvider();
  const code = await provider.getCode(address);

  if (!code || code === "0x") {
    throw new ContractNotDeployedError(
      `No hay contrato desplegado en ${address} en la red actual. ` +
        "RPC_URL y CONTRACT_ADDRESS deben apuntar a la misma red. " +
        "Local: npm run setup:local | Sepolia: npm run deploy:sepolia"
    );
  }
}

async function existeContrato(contratoId) {
  const contract = getContract();

  try {
    return await contract.existeContrato.staticCall(contratoId);
  } catch (err) {
    if (isBadContractDataError(err)) {
      throw new ContractNotDeployedError(
        `Llamada existeContrato fallo: el contrato en ${process.env.CONTRACT_ADDRESS} ` +
          "no responde en la red configurada (RPC_URL / CHAIN_ID incorrectos)."
      );
    }
    throw err;
  }
}

async function verificarContratoOnChain(contratoId, hashDocumento) {
  const contract = getContract();

  try {
    return await contract.verificarContrato.staticCall(contratoId, hashDocumento);
  } catch (err) {
    if (isBadContractDataError(err)) {
      throw new ContractNotDeployedError(
        `Llamada verificarContrato fallo en ${process.env.CONTRACT_ADDRESS}. Revisa RPC_URL y CONTRACT_ADDRESS.`
      );
    }
    throw err;
  }
}

async function obtenerRegistroOnChain(contratoId) {
  const contract = getContract();

  try {
    return await contract.obtenerRegistro(contratoId);
  } catch (err) {
    if (isBadContractDataError(err)) {
      throw new ContractNotDeployedError(
        `Llamada obtenerRegistro fallo en ${process.env.CONTRACT_ADDRESS}. Revisa RPC_URL y CONTRACT_ADDRESS.`
      );
    }
    throw err;
  }
}

module.exports = {
  ContractNotDeployedError,
  assertContractDeployed,
  existeContrato,
  verificarContratoOnChain,
  obtenerRegistroOnChain
};
