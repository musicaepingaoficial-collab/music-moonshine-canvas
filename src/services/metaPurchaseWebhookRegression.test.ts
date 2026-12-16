import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");
const readOptional = (path: string) => {
  const fullPath = resolve(process.cwd(), path);
  return existsSync(fullPath) ? readFileSync(fullPath, "utf8") : "";
};

describe("Purchase server-side após aprovação do Mercado Pago", () => {
  const webhook = read("supabase/functions/payment-webhook/index.ts");
  const capi = read("supabase/functions/meta-capi/index.ts");
  const createPayment = read("supabase/functions/create-payment/index.ts");
  const migration = readOptional("supabase/migrations/20261215211500_meta_purchase_delivery.sql");

  it("entrega Purchase antes das saídas específicas de PIX/cartão anônimo", () => {
    const delivery = webhook.indexOf("await deliverMetaPurchase(");
    const pendingBranch = webhook.indexOf('if (ref.startsWith("pending:"))', webhook.indexOf('payment.status === "approved"'));
    expect(delivery).toBeGreaterThan(-1);
    expect(pendingBranch).toBeGreaterThan(-1);
    expect(delivery).toBeLessThan(pendingBranch);
  });

  it("usa identificador estável e horário original do pagamento", () => {
    expect(webhook).toContain("purchase_mp_${payment.id}");
    expect(webhook).toContain("payment.date_approved");
    expect(capi).toContain("event_time?: number");
    expect(capi).toContain("event_time: body.event_time");
  });

  it("associa fbp/fbc ao pedido e envia a URL canônica", () => {
    expect(createPayment).toContain("fbp");
    expect(createPayment).toContain("fbc");
    expect(createPayment).toContain("paymentPayload.metadata");
    expect(webhook).toContain('event_source_url: "https://musicaepinga.com.br/"');
  });

  it("falha o webhook quando a CAPI rejeita e permite retry controlado", () => {
    expect(webhook).toContain("!capiResponse.ok || capiResult?.ok !== true");
    expect(webhook).toContain("mark_meta_purchase_failed");
    expect(webhook).toContain("claim_meta_purchase_delivery");
  });

  it("impede duas entregas do mesmo pagamento no banco", () => {
    expect(migration).toContain("payment_id text primary key");
    expect(migration).toContain("claim_meta_purchase_delivery");
    expect(migration).toContain("mark_meta_purchase_sent");
  });
});
