import { describe, expect, it } from "vitest";
import { verifyMercadoPagoSignature } from "../../supabase/functions/_shared/mercado-pago-signature";

async function sign(secret: string, manifest: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const result = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest));
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

describe("verifyMercadoPagoSignature", () => {
  const secret = "webhook-secret";
  const paymentId = "123456";
  const requestId = "request-abc";
  const timestamp = "1742505638683";

  it("aceita uma assinatura HMAC válida", async () => {
    const signature = await sign(
      secret,
      `id:${paymentId};request-id:${requestId};ts:${timestamp};`,
    );

    await expect(verifyMercadoPagoSignature({
      secret,
      paymentId,
      requestId,
      signatureHeader: `ts=${timestamp},v1=${signature}`,
    })).resolves.toBe(true);
  });

  it("rejeita assinatura alterada", async () => {
    await expect(verifyMercadoPagoSignature({
      secret,
      paymentId,
      requestId,
      signatureHeader: `ts=${timestamp},v1=${"0".repeat(64)}`,
    })).resolves.toBe(false);
  });

  it.each(["", "ts=123", "v1=abc", "ts=123,v1=not-hex"])(
    "rejeita cabeçalho inválido: %s",
    async (signatureHeader) => {
      await expect(verifyMercadoPagoSignature({
        secret,
        paymentId,
        requestId,
        signatureHeader,
      })).resolves.toBe(false);
    },
  );
});
