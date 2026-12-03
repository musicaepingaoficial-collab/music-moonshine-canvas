export type AdminPushData = Record<string, unknown>;

export function parseSaleAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
}

export function saleProduct(data: AdminPushData): string | null {
  const value = data.plan_name || data.product_title || data.pdf_title || data.plan_slug;
  if (value) return String(value);
  return data.module ? `Módulo ${String(data.module)}` : null;
}

export function isApprovedSale(kind?: unknown): boolean {
  return ["purchase_subscription", "purchase_new_user", "purchase_module", "purchase_pdf", "purchase_repertoire_zip"]
    .includes(String(kind || ""));
}

export function needsSaleEnrichment(data?: AdminPushData | null): boolean {
  if (!data) return true;
  return !data.buyer_email || parseSaleAmount(data.amount) === null || !saleProduct(data);
}

export const saleNotificationTestCases = [
  { id: "subscription", label: "Assinatura mensal", kind: "purchase_subscription", title: "💰 Venda de assinatura · R$ 19,90", body: "Cliente de Teste — Plano Mensal — PIX", data: { product_type: "subscription", plan_name: "Plano Mensal", amount: 19.9 } },
  { id: "new_user", label: "Novo assinante", kind: "purchase_new_user", title: "💰 Novo assinante · R$ 97,00", body: "Cliente de Teste — Plano Anual — Cartão", data: { product_type: "subscription", plan_name: "Plano Anual", amount: 97 } },
  { id: "repertoire_zip", label: "Repertório atualizado", kind: "purchase_repertoire_zip", title: "📕 Venda de repertório · R$ 47,00", body: "Cliente de Teste — Repertório Outubro — PIX", data: { product_type: "repertoire_zip", product_title: "Repertório Outubro", amount: 47 } },
  { id: "module", label: "Módulo Discografias", kind: "purchase_module", title: "📀 Venda de módulo · R$ 47,00", body: "Cliente de Teste — Módulo Discografias — PIX", data: { product_type: "module", module: "Discografias", amount: 47 } },
  { id: "pix", label: "PIX gerado", kind: "pix_generated", title: "🟡 PIX gerado · R$ 19,90", body: "Cliente de Teste — Plano Mensal — aguardando pagamento", data: { product_type: "subscription", plan_name: "Plano Mensal", amount: 19.9 } },
  { id: "rejected", label: "Pagamento recusado", kind: "purchase_rejected", title: "❌ Pagamento recusado · R$ 19,90", body: "Cliente de Teste — Plano Mensal — Cartão", data: { product_type: "subscription", plan_name: "Plano Mensal", amount: 19.9 } },
  { id: "refunded", label: "Reembolso", kind: "purchase_refunded", title: "↩️ Reembolso · R$ 97,00", body: "Cliente de Teste — Plano Anual", data: { product_type: "subscription", plan_name: "Plano Anual", amount: 97 } },
] as const;
