import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("inicialização do PWA", () => {
  const source = readFileSync(resolve(process.cwd(), "src/pwa.ts"), "utf8");

  it("não recarrega a página quando o service worker assume o controle pela primeira vez", () => {
    expect(source).toContain("const hadController = Boolean(navigator.serviceWorker.controller)");
    expect(source).toContain("if (!hadController) return;");
  });

  it("não recarrega automaticamente uma sessão aberta depois de uma atualização", () => {
    expect(source).not.toContain('window.addEventListener("player:idle"');
    expect(source).not.toContain("pendingReload");
    expect(source).toContain("pwa:update-ready");
  });
});
