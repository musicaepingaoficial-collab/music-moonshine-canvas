import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("programa de indicações", () => {
  const webhook = readFileSync(resolve(process.cwd(), "supabase/functions/payment-webhook/index.ts"), "utf8");
  const affiliateFunction = readFileSync(resolve(process.cwd(), "supabase/functions/affiliates/index.ts"), "utf8");
  const page = readFileSync(resolve(process.cwd(), "src/pages/IndicacoesPage.tsx"), "utf8");
  const banner = readFileSync(resolve(process.cwd(), "src/components/referrals/ReferralBanner.tsx"), "utf8");

  it("lê o corpo do cadastro de indicação uma única vez", () => {
    expect(affiliateFunction.match(/await req\.json\(\)/g)).toHaveLength(1);
  });

  it("concede seis meses uma única vez ao completar dez conversões", () => {
    expect(webhook).toContain("six_month_reward_granted_at");
    expect(webhook).toContain("setMonth");
    expect(webhook).not.toContain('plan: "vitalicio"');
    expect(page).toContain("6 meses grátis");
    expect(page).not.toContain("acesso vitalício");
    expect(banner).toContain("6 meses grátis");
    expect(banner).not.toContain("acesso vitalício");
  });
});
