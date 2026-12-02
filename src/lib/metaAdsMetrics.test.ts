import { describe, expect, it } from "vitest";
import { averageTicket, resultAfterAds, returnOnAdSpend } from "./metaAdsMetrics";

describe("métricas financeiras da Meta", () => {
  it("calcula resultado após anúncios, ROAS e ticket médio", () => {
    expect(resultAfterAds(5000, 1200)).toBe(3800);
    expect(returnOnAdSpend(5000, 1200)).toBeCloseTo(4.1667, 4);
    expect(averageTicket(5000, 100)).toBe(50);
  });

  it("não divide por zero", () => {
    expect(returnOnAdSpend(0, 0)).toBeNull();
    expect(averageTicket(0, 0)).toBeNull();
  });
});
