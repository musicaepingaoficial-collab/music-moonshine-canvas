import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("leitura das visitas no painel administrativo", () => {
  it("permite que apenas administradores autenticados consultem sales_page_views", () => {
    const migration = readFileSync(
      resolve(process.cwd(), "supabase/migrations/20261216060000_allow_admin_read_sales_page_views.sql"),
      "utf8",
    );

    expect(migration).toContain("FOR SELECT TO authenticated");
    expect(migration).toContain("public.has_role(auth.uid(), 'admin'::public.app_role)");
  });
});
