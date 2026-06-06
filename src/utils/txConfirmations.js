const LOCAL_CHAIN_IDS = new Set([31337n, 1337n]);

async function getRequiredConfirmations(provider) {
  const network = await provider.getNetwork();

  if (LOCAL_CHAIN_IDS.has(network.chainId)) {
    return 1;
  }

  return parseInt(process.env.TX_CONFIRMATIONS) || 2;
}

/**
 * Hardhat no mina bloques vacios: tx.wait(N>1) se queda colgado.
 * En red local usamos 1 confirmacion; en testnet/mainnet las del .env.
 */
async function waitForTransaction(tx, provider) {
  const confirmations = await getRequiredConfirmations(provider);
  return tx.wait(confirmations);
}

module.exports = { getRequiredConfirmations, waitForTransaction, LOCAL_CHAIN_IDS };
