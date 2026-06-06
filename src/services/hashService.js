const crypto = require("crypto");
const fs = require("fs");

function hashBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

function hashFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  return hashBuffer(buffer);
}

function verifyHash(buffer, expectedHash) {
  const actualHash = hashBuffer(buffer);
  return {
    valid: actualHash === expectedHash,
    actualHash,
    expectedHash
  };
}

module.exports = { hashBuffer, hashFile, verifyHash };
