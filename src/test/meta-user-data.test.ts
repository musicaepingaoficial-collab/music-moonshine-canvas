import { describe, expect, it } from "vitest";
import {
  normalizeEmail,
  normalizePhone,
  paymentEventTime,
} from "../../supabase/functions/_shared/meta-user-data.ts";

describe("Meta CAPI user data normalization", () => {
  it("normaliza e-mail antes do hash", () => {
    expect(normalizeEmail("  Cliente@Exemplo.COM ")).toBe("cliente@exemplo.com");
  });

  it("normaliza celular brasileiro com ou sem código do país", () => {
    expect(normalizePhone("(85) 98888-7777")).toBe("5585988887777");
    expect(normalizePhone("+55 (85) 98888-7777")).toBe("5585988887777");
  });

  it("converte a data original do pagamento para segundos Unix", () => {
    expect(paymentEventTime("2026-12-14T12:30:00.000Z")).toBe(1797251400);
  });
});
