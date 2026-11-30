interface MercadoPagoSignatureInput {
  secret: string;
  paymentId: string;
  requestId: string;
  signatureHeader: string;
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(value)) return null;

  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < value.length; index += 2) {
    bytes[index / 2] = Number.parseInt(value.slice(index, index + 2), 16);
  }
  return bytes;
}

function parseSignatureHeader(header: string) {
  const values = new Map<string, string>();

  for (const item of header.split(",")) {
    const separator = item.indexOf("=");
    if (separator === -1) continue;
    values.set(item.slice(0, separator).trim(), item.slice(separator + 1).trim());
  }

  return { timestamp: values.get("ts"), signature: values.get("v1") };
}

export async function verifyMercadoPagoSignature({
  secret,
  paymentId,
  requestId,
  signatureHeader,
}: MercadoPagoSignatureInput): Promise<boolean> {
  if (!secret || !paymentId || !requestId || !signatureHeader) return false;

  const { timestamp, signature } = parseSignatureHeader(signatureHeader);
  if (!timestamp || !signature) return false;

  const signatureBytes = hexToBytes(signature);
  if (!signatureBytes) return false;
  const signatureBuffer = new ArrayBuffer(signatureBytes.byteLength);
  new Uint8Array(signatureBuffer).set(signatureBytes);

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const manifest = `id:${paymentId};request-id:${requestId};ts:${timestamp};`;

  return crypto.subtle.verify(
    "HMAC",
    key,
    signatureBuffer,
    new TextEncoder().encode(manifest),
  );
}
