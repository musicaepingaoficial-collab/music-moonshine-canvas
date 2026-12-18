import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useCookieConsent", () => ({
  isCategoryAllowed: () => true,
}));

const settings = {
  id: "pixel-settings",
  meta_enabled: true,
  meta_pixel_id: "2841859449486309",
  meta_events: { page_view: true, view_content: true },
  google_ads_enabled: false,
  google_ads_conversion_id: null,
  google_ads_labels: {},
  gtm_enabled: false,
  gtm_container_id: null,
  ga4_enabled: false,
  ga4_measurement_id: null,
  kwai_enabled: false,
  kwai_pixel_id: null,
  utmify_enabled: false,
  tiktok_enabled: false,
  tiktok_pixel_id: null,
  meta_test_event_code: null,
  updated_at: "2026-12-17T00:00:00Z",
};

describe("fila de inicialização do Meta Pixel", () => {
  beforeEach(() => {
    vi.resetModules();
    delete window.fbq;
    localStorage.clear();
  });

  it("preserva PageView enquanto o script ainda está inicializando", async () => {
    const pixels = await import("./pixels");
    pixels.dispatchEvent("page_view", {}, { settings });

    const fbq = vi.fn();
    window.fbq = fbq;
    pixels.flushPendingMetaEvents();

    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith("track", "PageView", {}, expect.objectContaining({ eventID: expect.any(String) }));
  });

  it("preserva ViewContent chamado antes das configurações carregarem", async () => {
    const pixels = await import("./pixels");
    pixels.trackEvent("view_content", { content_ids: ["planos"], content_type: "product" });
    pixels._setCachedPixelSettings(settings);

    const fbq = vi.fn();
    window.fbq = fbq;
    pixels.flushPendingMetaEvents();

    expect(fbq).toHaveBeenCalledTimes(1);
    expect(fbq).toHaveBeenCalledWith(
      "track",
      "ViewContent",
      expect.objectContaining({ content_ids: ["planos"], content_type: "product" }),
      expect.objectContaining({ eventID: expect.any(String) }),
    );
  });

  it("envia PageView antes de ViewContent no primeiro lote", async () => {
    const pixels = await import("./pixels");
    pixels.dispatchEvent("view_content", { content_name: "Página de vendas" }, { settings, noCapi: true });
    pixels.dispatchEvent("page_view", {}, { settings });

    const fbq = vi.fn();
    window.fbq = fbq;
    pixels.flushPendingMetaEvents();
    pixels.flushPendingMetaEvents();

    expect(fbq.mock.calls.map((call) => call[1])).toEqual(["PageView", "ViewContent"]);
  });
});
