import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("conteúdo das notificações push", () => {
  const source = readFileSync(
    resolve(process.cwd(), "supabase/functions/send-admin-push/index.ts"),
    "utf8",
  );

  it("envia o JSON criptografado pelo protocolo Web Push", () => {
    expect(source).toContain("sendNotification");
    expect(source).not.toContain('"Content-Type": "text/plain;charset=utf-8"');
  });
});
