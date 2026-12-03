import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("saída na seleção de planos", () => {
  const dialog = readFileSync(resolve(process.cwd(), "src/components/subscription/SubscriptionDialog.tsx"), "utf8");
  const gate = readFileSync(resolve(process.cwd(), "src/pages/PlanosGatePage.tsx"), "utf8");

  it("mantém a ação de sair dentro da área interativa do diálogo modal", () => {
    expect(dialog).toContain("onSignOut?: () => void");
    expect(dialog).toContain("onClick={onSignOut}");
    expect(gate).toContain("onSignOut={handleSignOut}");
    expect(gate).not.toContain('className="fixed right-3');
  });
});
