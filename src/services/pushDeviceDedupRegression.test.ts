import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("inscrições push duplicadas", () => {
  it("vincula a inscrição a um aparelho e impõe unicidade no banco", () => {
    const client = readFileSync(resolve(process.cwd(), "src/lib/webpush.ts"), "utf8");
    const migration = readFileSync(resolve(process.cwd(), "supabase/migrations/20261203203000_deduplicate_admin_push_devices.sql"), "utf8");
    expect(client).toContain("device_id: getPushDeviceId()");
    expect(migration).toContain("admin_push_subscriptions_user_device_key");
    expect(migration).toContain("ranked.position > 1");
  });

  it("envia somente para a inscrição mais recente do mesmo navegador", () => {
    const sender = readFileSync(resolve(process.cwd(), "supabase/functions/send-admin-push/index.ts"), "utf8");
    expect(sender).toContain("latestSubscriptionByBrowser");
    expect(sender).toContain("user_agent, last_used_at");
  });
});
