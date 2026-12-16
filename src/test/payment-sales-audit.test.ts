import { describe, expect, it } from "vitest";
import { aggregatePaymentSales, isPlatformPayment } from "../../supabase/functions/_shared/payment-sales.ts";

describe("contagem real de vendas por pagamento", () => {
  it("conta apenas aprovados distintos e separa os demais status e testes", () => {
    const result = aggregatePaymentSales([
      { id: 1, status: "approved", external_reference: "pending:a" },
      { id: 1, status: "approved", external_reference: "pending:a" },
      { id: 2, status: "pending", external_reference: "pending:b" },
      { id: 3, status: "cancelled", status_detail: "expired", external_reference: "pending:c" },
      { id: 4, status: "cancelled", external_reference: "pending:d" },
      { id: 5, status: "refunded", external_reference: "pending:e" },
      { id: 6, status: "approved", live_mode: false, external_reference: "pending:f" },
      { id: 7, status: "approved", payer: { email: "cliente+teste@example.com" }, external_reference: "pending:g" },
      { id: 8, status: "rejected", external_reference: "pending:h" },
      { id: 9, status: "approved", external_reference: "pending:a" },
    ]);

    expect(result.distinctPayments).toBe(9);
    expect(result.duplicates).toBe(1);
    expect(result.duplicateOrders).toBe(1);
    expect(result.repeatedOrders).toBe(1);
    expect(result.byStatus).toEqual({
      approved: 2,
      pending: 1,
      expired: 1,
      cancelled: 2,
      refunded: 1,
      test: 2,
    });
    expect(result.approvedSales).toBe(2);
  });

  it("separa pagamentos da plataforma de movimentações externas", () => {
    expect(isPlatformPayment({ external_reference: "pending:abc" })).toBe(true);
    expect(isPlatformPayment({ external_reference: "550e8400-e29b-41d4-a716-446655440000:mensal" })).toBe(true);
    expect(isPlatformPayment({ external_reference: "outra-loja" })).toBe(false);
  });
});
