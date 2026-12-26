import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function signVibedPayload(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyVibedSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
): boolean {
  if (!rawBody || !signatureHeader || !secret) return false;

  const provided = signatureHeader.trim().toLowerCase().replace(/^sha256=/, "");
  if (!/^[0-9a-f]+$/.test(provided)) return false;

  const expected = signVibedPayload(rawBody, secret);
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

const runtimeStore = globalThis as typeof globalThis & { __vibebridgeWebhookSecret?: string };

export function getWebhookSecret(): string | undefined {
  const configured = process.env.VIBED_WEBHOOK_SECRET?.trim();
  if (configured) return configured;
  if (process.env.VIBED_API_KEY?.trim()) return undefined;
  if (!runtimeStore.__vibebridgeWebhookSecret) {
    runtimeStore.__vibebridgeWebhookSecret = randomBytes(32).toString("hex");
  }
  return runtimeStore.__vibebridgeWebhookSecret;
}
