const CircuitBreaker = require("opossum");

function createBlockchainBreaker(fn) {
  const options = {
    timeout: parseInt(process.env.TX_TIMEOUT_MS) || 120000,
    errorThresholdPercentage: parseInt(process.env.CB_FAILURE_THRESHOLD) || 50,
    successThreshold: parseInt(process.env.CB_SUCCESS_THRESHOLD) || 2,
    resetTimeout: parseInt(process.env.CB_RESET_TIMEOUT_MS) || 30000,
    volumeThreshold: 3
  };

  const breaker = new CircuitBreaker(fn, options);

  breaker.on("open", () => console.warn("Circuit Breaker ABIERTO — blockchain no disponible"));
  breaker.on("halfOpen", () => console.info("Circuit Breaker SEMI-ABIERTO — probando recuperacion"));
  breaker.on("close", () => console.info("Circuit Breaker CERRADO — blockchain disponible"));
  breaker.on("fallback", (result) => console.warn("Fallback activado:", result));

  return breaker;
}

module.exports = { createBlockchainBreaker };
