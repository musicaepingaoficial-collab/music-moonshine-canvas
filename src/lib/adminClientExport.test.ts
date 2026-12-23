import { describe, expect, it } from "vitest";
import { buildClientsCsv, classifyClient, getCurrentSubscription } from "./adminClientExport";

const base = {
  id: "u1",
  name: "Cliente Teste",
  email: "cliente@example.com",
  whatsapp: "85999999999",
  cpf: "52998224725",
  has_discografias: false,
  created_at: "2026-01-01T12:00:00Z",
  updated_at: "2026-01-02T12:00:00Z",
  avatar_url: null,
  anonymized_at: null,
  referred_by: null,
  assinaturas: [],
};

describe("segmentação de clientes", () => {
  it("separa ativos, somente cadastrados e antigos clientes", () => {
    expect(classifyClient(base, new Date("2026-12-23T12:00:00Z"))).toBe("registered_only");
    expect(classifyClient({
      ...base,
      assinaturas: [{ id: "s1", plan: "mensal", status: "active", price: 19.9, starts_at: "2026-12-20T00:00:00Z", expires_at: "2027-01-20T00:00:00Z", created_at: "2026-12-20T00:00:00Z" }],
    }, new Date("2026-12-23T12:00:00Z"))).toBe("active");
    expect(classifyClient({
      ...base,
      assinaturas: [{ id: "s2", plan: "mensal", status: "active", price: 19.9, starts_at: "2026-10-01T00:00:00Z", expires_at: "2026-11-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z" }],
    }, new Date("2026-12-23T12:00:00Z"))).toBe("inactive");
  });

  it("ignora teste grátis e seleciona somente assinatura vigente", () => {
    const client = {
      ...base,
      assinaturas: [
        { id: "trial", plan: "trial", status: "active", price: 0, starts_at: "2026-12-01T00:00:00Z", expires_at: null, created_at: "2026-12-01T00:00:00Z" },
        { id: "paid", plan: "anual", status: "active", price: 99.9, starts_at: "2026-12-20T00:00:00Z", expires_at: "2027-12-20T00:00:00Z", created_at: "2026-12-20T00:00:00Z" },
      ],
    };
    expect(getCurrentSubscription(client, new Date("2026-12-23T12:00:00Z"))?.id).toBe("paid");
  });

  it("gera CSV com BOM, dados atuais e histórico sem fórmulas executáveis", () => {
    const csv = buildClientsCsv([{ ...base, name: "=PERIGO", recovery_sent_at: "2026-12-22T10:00:00Z", recovery_template_id: "retorno" }], new Date("2026-12-23T12:00:00Z"));
    expect(csv.startsWith("\ufeff")).toBe(true);
    expect(csv).toContain("Categoria do cliente");
    expect(csv).toContain("Somente cadastrado");
    expect(csv).toContain("'=PERIGO");
    expect(csv).toContain("retorno");
  });
});
