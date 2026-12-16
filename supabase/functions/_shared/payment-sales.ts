export type PaymentStatusGroup =
  | "approved"
  | "pending"
  | "expired"
  | "cancelled"
  | "refunded"
  | "test";

export type PaymentForSalesAudit = {
  id?: string | number | null;
  status?: string | null;
  status_detail?: string | null;
  live_mode?: boolean | null;
  external_reference?: string | null;
  payer?: { email?: string | null } | null;
  metadata?: Record<string, unknown> | null;
  transaction_amount?: number | null;
};

const pendingStatuses = new Set(["pending", "authorized", "in_process", "in_mediation"]);
const refundedStatuses = new Set(["refunded", "charged_back"]);

export function isTestPayment(payment: PaymentForSalesAudit): boolean {
  const email = payment.payer?.email?.trim().toLowerCase() ?? "";
  const reference = payment.external_reference?.trim().toLowerCase() ?? "";
  return payment.live_mode === false
    || payment.metadata?.is_test === true
    || email.includes("+teste")
    || email.includes("+test")
    || reference.startsWith("test:");
}

export function isPlatformPayment(payment: PaymentForSalesAudit): boolean {
  const reference = payment.external_reference?.trim() ?? "";
  const sourceUrl = typeof payment.metadata?.event_source_url === "string"
    ? payment.metadata.event_source_url
    : "";
  return /^(pending|pdf|discografia):/i.test(reference)
    || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:/i.test(reference)
    || sourceUrl.includes("musicaepinga.com.br");
}

export function paymentStatusGroup(payment: PaymentForSalesAudit): PaymentStatusGroup {
  if (isTestPayment(payment)) return "test";
  const status = payment.status?.toLowerCase() ?? "pending";
  const detail = payment.status_detail?.toLowerCase() ?? "";
  if (status === "approved") return "approved";
  if (pendingStatuses.has(status)) return "pending";
  if (refundedStatuses.has(status)) return "refunded";
  if (status === "cancelled" && detail.includes("expir")) return "expired";
  if (status === "cancelled" || status === "rejected") return "cancelled";
  return "pending";
}

export function aggregatePaymentSales(payments: PaymentForSalesAudit[]) {
  const distinct = new Map<string, PaymentForSalesAudit>();
  let missingPaymentId = 0;
  for (const payment of payments) {
    const id = payment.id == null ? "" : String(payment.id).trim();
    if (!id) {
      missingPaymentId += 1;
      continue;
    }
    distinct.set(id, payment);
  }

  const byStatus: Record<PaymentStatusGroup, number> = {
    approved: 0,
    pending: 0,
    expired: 0,
    cancelled: 0,
    refunded: 0,
    test: 0,
  };
  let approvedRevenue = 0;
  const orderCounts = new Map<string, number>();
  for (const payment of distinct.values()) {
    const group = paymentStatusGroup(payment);
    byStatus[group] += 1;
    if (group === "approved") approvedRevenue += Number(payment.transaction_amount || 0);
    const reference = payment.external_reference?.trim();
    if (reference) orderCounts.set(reference, (orderCounts.get(reference) ?? 0) + 1);
  }

  return {
    rawRecords: payments.length,
    distinctPayments: distinct.size,
    duplicates: payments.length - distinct.size - missingPaymentId,
    duplicateOrders: [...orderCounts.values()].reduce((total, count) => total + Math.max(0, count - 1), 0),
    repeatedOrders: [...orderCounts.values()].filter((count) => count > 1).length,
    missingPaymentId,
    approvedSales: byStatus.approved,
    approvedRevenue,
    byStatus,
  };
}
