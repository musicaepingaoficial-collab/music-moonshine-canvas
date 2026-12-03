import { describe, expect, it } from "vitest";
import { isApprovedSale, needsSaleEnrichment, parseSaleAmount, saleNotificationTestCases, saleProduct } from "./adminPushEvents";

describe("dados das notificações de venda", () => {
  it("normaliza valores numéricos brasileiros", () => {
    expect(parseSaleAmount("R$ 97,00")).toBe(97);
    expect(parseSaleAmount(19.9)).toBe(19.9);
  });
  it("reconhece venda de repertório ZIP e seu produto", () => {
    expect(isApprovedSale("purchase_repertoire_zip")).toBe(true);
    expect(saleProduct({ product_title: "Repertório Outubro" })).toBe("Repertório Outubro");
  });
  it("enriquece registros que tenham e-mail, mas não valor ou produto", () => {
    expect(needsSaleEnrichment({ buyer_email: "cliente@example.com" })).toBe(true);
    expect(needsSaleEnrichment({ buyer_email: "cliente@example.com", amount: 47, plan_name: "Anual" })).toBe(false);
  });
  it("oferece exemplos completos para todos os tipos de teste", () => {
    expect(saleNotificationTestCases).toHaveLength(7);
    expect(saleNotificationTestCases.every((item) => item.title && item.body && item.data.amount > 0)).toBe(true);
  });
});
