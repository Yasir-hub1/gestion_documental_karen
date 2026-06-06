const { getPinataConfig } = require("../config/pinata");

function buildPublicUrl(cid) {
  const { gatewayBaseUrl, gatewayKey } = getPinataConfig();
  const url = `${gatewayBaseUrl}/ipfs/${cid}`;
  return gatewayKey ? `${url}?pinataGatewayToken=${gatewayKey}` : url;
}

/**
 * Sube un PDF a IPFS via Pinata y retorna CID + URL publica.
 */
async function uploadContract(buffer, contratoId, contentType = "application/pdf") {
  const { jwt, apiUrl } = getPinataConfig();
  const filename = `${contratoId}.pdf`;

  const formData = new FormData();
  formData.append("file", new Blob([buffer], { type: contentType }), filename);
  formData.append(
    "pinataMetadata",
    JSON.stringify({
      name: filename,
      keyvalues: {
        contratoId,
        type: "contract",
        uploadedAt: new Date().toISOString()
      }
    })
  );
  formData.append(
    "pinataOptions",
    JSON.stringify({ cidVersion: 1 })
  );

  const response = await fetch(`${apiUrl}/pinning/pinFileToIPFS`, {
    method: "POST",
    headers: { Authorization: `Bearer ${jwt}` },
    body: formData
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Pinata upload failed (${response.status}): ${errorBody}`);
  }

  const result = await response.json();
  const cid = result.IpfsHash;

  return {
    cid,
    url: buildPublicUrl(cid)
  };
}

/**
 * URL publica del documento en el gateway de Pinata.
 */
function getPublicUrl(cid) {
  return buildPublicUrl(cid);
}

/**
 * Descarga el PDF desde IPFS via gateway.
 */
async function downloadContract(cid) {
  const url = buildPublicUrl(cid);
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`IPFS download failed (${response.status}) for CID ${cid}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Verifica si el CID responde en el gateway.
 */
async function existsOnIpfs(cid) {
  try {
    const response = await fetch(buildPublicUrl(cid), { method: "HEAD" });
    return response.ok;
  } catch {
    return false;
  }
}

module.exports = { uploadContract, getPublicUrl, downloadContract, existsOnIpfs };
