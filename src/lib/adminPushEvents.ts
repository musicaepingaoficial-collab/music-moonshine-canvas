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
