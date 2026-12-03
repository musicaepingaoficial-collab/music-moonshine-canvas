import { describe, expect, it } from "vitest";
import { calculateAffiliateRewardMonths, nextAffiliateBonusAt } from "./affiliateRewards";

describe("recompensa cumulativa de indicações", () => {
  it.each([
    [0, 0], [1, 0], [2, 1], [4, 2], [8, 4], [10, 11],
    [12, 12], [18, 15], [20, 22], [30, 33],
  ])("%i indicações concedem %i meses", (referrals, months) => {
    expect(calculateAffiliateRewardMonths(referrals)).toBe(months);
  });

  it("continua a meta depois de cada bloco de dez", () => {
    expect(nextAffiliateBonusAt(10)).toBe(20);
    expect(nextAffiliateBonusAt(20)).toBe(30);
  });
});
