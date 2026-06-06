function getGatewayBaseUrl() {
  const gateway = process.env.PINATA_GATEWAY || "gateway.pinata.cloud";
  if (gateway.startsWith("http")) {
    return gateway.replace(/\/$/, "");
  }
  return `https://${gateway}`;
}

function getPinataConfig() {
  return {
    jwt: process.env.PINATA_JWT,
    gatewayBaseUrl: getGatewayBaseUrl(),
    gatewayKey: process.env.PINATA_GATEWAY_KEY || null,
    apiUrl: "https://api.pinata.cloud"
  };
}

module.exports = { getPinataConfig, getGatewayBaseUrl };
