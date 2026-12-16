import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("oferta e checkout dos planos", () => {
  it("cadastra os valores e prazos aprovados", () => {
    const migration = read("supabase/migrations/20261216120000_sales_mobile_offer.sql");
    expect(migration).toContain("'mensal', 'Mensal', 19.90, 30");
    expect(migration).toContain("'semestral', 'Semestral', 79.90, 180");
    expect(migration).toContain("'anual', 'Anual', 99.90, 365");
  });

  it("limita o cartão a três parcelas também no servidor", () => {
    const payment = read("supabase/functions/create-payment/index.ts");
    expect(payment).toContain("requestedInstallments > 3");
  });
});
