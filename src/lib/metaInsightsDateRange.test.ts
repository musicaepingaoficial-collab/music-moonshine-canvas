import { describe, expect, it } from "vitest";
import { getMetaInsightsSince } from "../../supabase/functions/_shared/meta-insights-date-range";

describe("getMetaInsightsSince", () => {
  it("limita o período completo aos 37 meses aceitos pela Meta", () => {
    const until = new Date("2026-12-02T18:00:00.000Z");

    expect(getMetaInsightsSince(until, true, 7).toISOString()).toBe("2023-11-02T18:00:00.000Z");
  });
});
