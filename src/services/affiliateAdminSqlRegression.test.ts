import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261204141000_fix_admin_affiliate_stats_ambiguity.sql",
  "utf8",
);

describe("consulta administrativa de afiliados", () => {
  it("qualifica afiliado_id nas agregações para não colidir com a coluna de retorno", () => {
    expect(migration).not.toMatch(/group by afiliado_id/i);
  });
});
