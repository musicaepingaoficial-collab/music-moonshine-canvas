import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("limite técnico de preparação de downloads", () => {
  const source = readFileSync(resolve(process.cwd(), "supabase/functions/download/index.ts"), "utf8");

  it("não bloqueia repertórios grandes pelo antigo limite de lotes por hora", () => {
    expect(source).not.toContain("DOWNLOAD_LIMIT_PER_HOUR");
    expect(source).toContain("DOWNLOAD_REQUEST_LIMIT_PER_MINUTE");
    expect(source).toContain('"Retry-After"');
  });

  it("valida a assinatura antes de consumir a proteção contra rajadas", () => {
    const subscriptionCheck = source.indexOf('.from("assinaturas")');
    const rateLimitCheck = source.indexOf("checkDownloadRequestRateLimit(user.id)");

    expect(subscriptionCheck).toBeGreaterThan(-1);
    expect(rateLimitCheck).toBeGreaterThan(subscriptionCheck);
  });
});
