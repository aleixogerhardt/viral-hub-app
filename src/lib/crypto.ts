import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const cachedKey = { value: null as Buffer | null };

async function getKey(): Promise<Buffer> {
  if (cachedKey.value) return cachedKey.value;
  const envKey = process.env.APP_ENCRYPTION_KEY?.trim();
  if (envKey) {
    const buf = /^[0-9a-fA-F]{64}$/.test(envKey) ? Buffer.from(envKey, "hex") : Buffer.from(envKey, "base64");
    if (buf.length !== 32) throw new Error("APP_ENCRYPTION_KEY deve ter 32 bytes (base64 ou hex de 64 caracteres).");
    cachedKey.value = buf;
    return buf;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("APP_ENCRYPTION_KEY não configurada. Defina a chave para criptografar tokens da Meta.");
  }
  // Desenvolvimento: chave local persistente para não invalidar tokens a cada restart.
  const { ensureDataDirs, dataPath } = await import("./paths");
  const fs = await import("node:fs");
  const path = dataPath("encryption.key");
  ensureDataDirs();
  if (fs.existsSync(path)) {
    cachedKey.value = Buffer.from(fs.readFileSync(path, "utf8").trim(), "base64");
  } else {
    const key = randomBytes(32);
    fs.writeFileSync(path, key.toString("base64"), { mode: 0o600 });
    cachedKey.value = key;
  }
  if (cachedKey.value.length !== 32) throw new Error("Chave local inválida em .data/encryption.key");
  return cachedKey.value;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export async function encryptSecret(plain: string): Promise<string> {
  if (!plain) return "";
  const key = await getKey();
  const { createCipheriv } = await import("node:crypto");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64")}.${tag.toString("base64")}.${enc.toString("base64")}`;
}

export async function decryptSecret(payload: string): Promise<string> {
  if (!payload) return "";
  const [version, ivB64, tagB64, dataB64] = payload.split(".");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) throw new Error("Token criptografado inválido.");
  const key = await getKey();
  const { createDecipheriv } = await import("node:crypto");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

async function mediaKey(): Promise<Buffer> {
  const key = await getKey();
  return createHmac("sha256", key).update("viralhub-media-url-v1").digest();
}

/** URL assinada para a Meta baixar mídia sem sessão de usuário. */
export async function signMediaToken(id: string, kind: "video" | "thumb", ttlSeconds = 7200): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${kind}:${id}:${exp}`;
  const sig = createHmac("sha256", await mediaKey()).update(payload).digest("base64url");
  return `${Buffer.from(payload).toString("base64url")}.${sig}`;
}

export async function verifyMediaToken(token: string, expectedKind: "video" | "thumb"): Promise<{ id: string } | null> {
  try {
    const [payloadB64, sig] = token.split(".");
    if (!payloadB64 || !sig) return null;
    const payload = Buffer.from(payloadB64, "base64url").toString("utf8");
    const [kind, id, exp] = payload.split(":");
    if (kind !== expectedKind || !id) return null;
    if (Number(exp) * 1000 < Date.now()) return null;
    const expected = createHmac("sha256", await mediaKey()).update(payload).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return { id };
  } catch {
    return null;
  }
}

export function mask(value: string | undefined | null): string {
  if (!value) return "";
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 4)}••••${value.slice(-4)}`;
}
