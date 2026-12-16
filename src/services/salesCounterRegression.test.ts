import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("contador de vendas aprovadas", () => {
  const page = read("src/pages/admin/AdminSalesPageStats.tsx");
  const edge = read("supabase/functions/meta-ads-insights/index.ts");

  it("não usa a ação purchase da Meta como número de vendas reais", () => {
    expect(page).toContain("paymentSales?.approvedSales");
    expect(page).toContain("Compras atribuídas (Meta)");
  });

  it("consolida pagamentos do Mercado Pago por ID e status", () => {
    expect(edge).toContain("aggregatePaymentSales");
    expect(edge).toContain("/v1/payments/search");
    expect(edge).toContain("preferredPurchaseValue(row.actions)");
    expect(edge).not.toContain('actionValue(row.actions, ["purchase"])');
    expect(edge).toContain("getMercadoPagoRange(periodSince, periodUntil)");
    expect(edge).not.toContain("A API do Mercado Pago limita a consulta aos últimos 12 meses");
  });
});
