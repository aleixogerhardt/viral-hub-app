import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decryptSecret,
  encryptSecret,
  mask,
  randomToken,
  sha256,
  signMediaToken,
  verifyMediaToken,
} from "../src/lib/crypto";

// Chave fixa de 32 bytes para o teste. O módulo só lê a env na primeira chamada.
process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

describe("sha256 / randomToken / mask", () => {
  it("calcula SHA-256 conhecido", () => {
    assert.equal(sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("gera tokens aleatórios em base64url", () => {
    const a = randomToken();
    const b = randomToken();
    assert.notEqual(a, b);
    assert.match(a, /^[A-Za-z0-9_-]+$/);
    assert.equal(randomToken(16).length, 22);
  });

  it("mascara valores sem expor o segredo", () => {
    assert.equal(mask(""), "");
    assert.equal(mask(null), "");
    assert.equal(mask("12345678"), "••••");
    assert.equal(mask("EAAB1234567890"), "EAAB••••7890");
  });
});

describe("encryptSecret / decryptSecret", () => {
  it("faz round-trip com AES-256-GCM", async () => {
    const plain = "token-da-meta-ção-🔒";
    const encrypted = await encryptSecret(plain);
    assert.match(encrypted, /^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$/);
    assert.notEqual(encrypted, plain);
    assert.equal(await decryptSecret(encrypted), plain);
  });

  it("usa IV diferente a cada criptografia", async () => {
    assert.notEqual(await encryptSecret("mesmo-valor"), await encryptSecret("mesmo-valor"));
  });

  it("mantém string vazia como string vazia", async () => {
    assert.equal(await encryptSecret(""), "");
    assert.equal(await decryptSecret(""), "");
  });

  it("rejeita payload corrompido ou inválido", async () => {
    const encrypted = await encryptSecret("segredo");
    const parts = encrypted.split(".");
    const tamperedData = `${parts[0]}.${parts[1]}.${parts[2]}.${Buffer.from("outro").toString("base64")}`;
    await assert.rejects(() => decryptSecret(tamperedData));
    await assert.rejects(() => decryptSecret("v2.a.b.c"), /inválido/i);
    await assert.rejects(() => decryptSecret("texto-sem-formato"), /inválido/i);
  });
});

describe("tokens de mídia assinados", () => {
  it("assina e valida vídeo e miniatura", async () => {
    const videoToken = await signMediaToken("video-123", "video");
    const thumbToken = await signMediaToken("thumb-123", "thumb");
    assert.deepEqual(await verifyMediaToken(videoToken, "video"), { id: "video-123" });
    assert.deepEqual(await verifyMediaToken(thumbToken, "thumb"), { id: "thumb-123" });
  });

  it("rejeita tipo errado, adulteração e token expirado", async () => {
    const token = await signMediaToken("video-123", "video");
    assert.equal(await verifyMediaToken(token, "thumb"), null);

    const [payload, signature] = token.split(".");
    const tamperedPayload = Buffer.from("video:video-999:9999999999").toString("base64url");
    assert.equal(await verifyMediaToken(`${tamperedPayload}.${signature}`, "video"), null);
    assert.equal(await verifyMediaToken(`${payload}.${signature}x`, "video"), null);

    const expired = await signMediaToken("video-123", "video", -1);
    assert.equal(await verifyMediaToken(expired, "video"), null);
  });

  it("rejeita token malformado", async () => {
    assert.equal(await verifyMediaToken("", "video"), null);
    assert.equal(await verifyMediaToken("sem-ponto", "video"), null);
    assert.equal(await verifyMediaToken("a.b", "video"), null);
  });
});
