import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";

// Redis-এ রাখা API key এই গোপন শব্দ (ENCRYPTION_SECRET) দিয়ে AES-256-GCM এনক্রিপ্ট হয়।
// ডেটাবেস ফাঁস হলেও ENCRYPTION_SECRET ছাড়া key পড়া যায় না।

const MIN_SECRET_LENGTH = 16;

export function encryptionReady(): boolean {
  return (process.env.ENCRYPTION_SECRET ?? "").length >= MIN_SECRET_LENGTH;
}

let cached: { secret: string; key: Buffer } | null = null;

function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET ?? "";
  if (secret.length < MIN_SECRET_LENGTH) {
    throw new Error("ENCRYPTION_SECRET সেট নেই বা ১৬ অক্ষরের কম");
  }
  if (!cached || cached.secret !== secret) {
    cached = { secret, key: scryptSync(secret, "free-ai-chat/v1", 32) };
  }
  return cached.key;
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, enc].map((b) => b.toString("base64")).join(".");
}

export function decrypt(payload: string): string {
  const [iv, tag, enc] = payload.split(".").map((p) => Buffer.from(p, "base64"));
  if (!iv || !tag || !enc) throw new Error("এনক্রিপ্ট করা ডেটা নষ্ট");
  const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}
