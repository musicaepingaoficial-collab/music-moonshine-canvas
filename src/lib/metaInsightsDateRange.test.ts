import { describe, expect, it } from "vitest";
import {
  getMercadoPagoRange,
  getMetaInsightsSince,
  isMetaInsightsRangeAllowed,
} from "../../supabase/functions/_shared/meta-insights-date-range";

describe("getMetaInsightsSince", () => {
  it("limita o período completo aos 37 meses aceitos pela Meta", () => {
    const until = new Date("2026-12-02T18:00:00.000Z");

    expect(getMetaInsightsSince(until, true, 7).toISOString()).toBe("2023-11-02T18:00:00.000Z");
  });

  it("aceita o dia inicial completo no limite de 37 meses", () => {
    expect(isMetaInsightsRangeAllowed(
      new Date("2023-11-16T03:00:00.000Z"),
      new Date("2026-12-17T02:59:59.999Z"),
    )).toBe(true);
  });

  it("limita apenas o Mercado Pago aos 12 meses sem invalidar o período da Meta", () => {
    expect(getMercadoPagoRange("2023-11-16", "2026-12-16")).toEqual({
      since: "2025-12-16",
      until: "2026-12-16",
      limited: true,
    });
  });
});
