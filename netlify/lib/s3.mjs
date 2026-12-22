import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export function isStorageConfigured() {
  return Boolean(
    process.env.S3_ENDPOINT &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY &&
    process.env.S3_BUCKET
  );
}

function getClient() {
  return new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
  });
}

export async function createUploadPresignedUrl(key, contentType = "video/mp4") {
  if (!isStorageConfigured()) {
    return { configured: false, message: "S3/R2 env vars not set yet." };
  }
  const client = getClient();
  const cmd = new PutObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
    ContentType: contentType,
  });
  const uploadUrl = await getSignedUrl(client, cmd, { expiresIn: 3600 });
  const publicBase = (process.env.S3_PUBLIC_URL || "").replace(/\/$/, "");
  return {
    configured: true,
    uploadUrl,
    publicUrl: publicBase ? `${publicBase}/${key}` : uploadUrl.split("?")[0],
  };
}

export async function createStreamPresignedUrl(key) {
  if (!isStorageConfigured()) {
    return { configured: false };
  }
  const client = getClient();
  const cmd = new GetObjectCommand({
    Bucket: process.env.S3_BUCKET,
    Key: key,
  });
  const streamUrl = await getSignedUrl(client, cmd, { expiresIn: 7200 });
  return { configured: true, streamUrl };
}
