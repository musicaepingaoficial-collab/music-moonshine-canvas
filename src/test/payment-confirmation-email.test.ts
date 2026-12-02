import { describe, expect, it } from "vitest";
import { buildSubscriptionPaymentConfirmation } from "../../supabase/functions/_shared/payment-confirmation-email";

describe("buildSubscriptionPaymentConfirmation", () => {
  it("gera a confirmação para uma assinatura já cadastrada", () => {
    const message = buildSubscriptionPaymentConfirmation({
      customerName: "Cliente <Teste>",
      planName: "Mensal",
      expiresAt: "2026-12-31T23:59:59.000Z",
      isLifetime: false,
    });

    expect(message.subject).toBe("Pagamento confirmado! Seu acesso está ativo");
    expect(message.html).toContain("Cliente &lt;Teste&gt;");
    expect(message.html).toContain("Mensal");
    expect(message.html).toContain("31/12/2026");
    expect(message.html).toContain("https://www.musicaepinga.com.br/dashboard");
    expect(message.html.match(/<!DOCTYPE html>/g)).toHaveLength(1);
  });

  it("descreve o plano vitalício sem data de expiração", () => {
    const message = buildSubscriptionPaymentConfirmation({
      customerName: null,
      planName: "Vitalício",
      expiresAt: null,
      isLifetime: true,
    });

    expect(message.html).toContain("Olá!");
    expect(message.html).toContain("não expira");
  });
});
