import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export class R2NotConfigured extends Error { status = 503; constructor() { super("File storage isn't set up yet. Ask the platform admin to configure Cloudflare R2."); } }

export const r2Configured = () => !!(process.env.R2_ACCOUNT_ID && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET);

let client: S3Client | null = null;
function s3() {
  if (!r2Configured()) throw new R2NotConfigured();
  client ??= new S3Client({ region: "auto", endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID!, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY! } });
  return client;
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key, Body: body, ContentType: contentType }));
}

export async function getObjectBuffer(key: string): Promise<Buffer> {
  const r = await s3().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET!, Key: key }));
  const bytes = await r.Body!.transformToByteArray();
  return Buffer.from(bytes);
}

export const publicUrl = (key: string) => (process.env.NEXT_PUBLIC_R2_PUBLIC_URL ? `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL.replace(/\/$/, "")}/${key}` : undefined);
