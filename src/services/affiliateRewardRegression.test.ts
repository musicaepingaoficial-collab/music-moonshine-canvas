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

  it("concede meses cumulativos e bônus a cada dez conversões", () => {
    expect(webhook).toContain("reward_months_granted");
    expect(webhook).toContain('from("affiliate_program_settings")');
    expect(webhook).toContain("Math.floor(total / programSettings.referrals_per_reward)");
    expect(webhook).toContain("Math.floor(total / programSettings.bonus_interval)");
    expect(webhook).toContain("setMonth");
    expect(webhook).not.toContain('plan: "vitalicio"');
    expect(page).toContain("6 meses de bônus");
    expect(page).not.toContain("acesso vitalício");
    expect(banner).toContain("bônus de ${bonusMonths} meses");
    expect(banner).not.toContain("acesso vitalício");
  });
});
