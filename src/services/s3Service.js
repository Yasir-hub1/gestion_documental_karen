const { PutObjectCommand, GetObjectCommand, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { s3Client } = require("../config/s3");

const BUCKET = process.env.S3_BUCKET_CONTRACTS;

async function uploadContract(buffer, contratoId, contentType = "application/pdf") {
  const key = `contratos/${new Date().getFullYear()}/${contratoId}.pdf`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      Metadata: {
        "contrato-id": contratoId,
        "upload-date": new Date().toISOString()
      },
      ServerSideEncryption: "AES256"
    })
  );

  return { key };
}

async function getSignedDownloadUrl(key, expiresInSeconds = 3600) {
  const command = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}

async function downloadContract(key) {
  const response = await s3Client.send(
    new GetObjectCommand({
      Bucket: BUCKET,
      Key: key
    })
  );

  const chunks = [];
  for await (const chunk of response.Body) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function existsInS3(key) {
  try {
    await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

module.exports = { uploadContract, getSignedDownloadUrl, downloadContract, existsInS3 };
