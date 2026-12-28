import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PublicCheckoutDialog } from "./PublicCheckoutDialog";

const mocks = vi.hoisted(() => ({ checkEmail: vi.fn(), createPix: vi.fn(), track: vi.fn(), rpc: vi.fn(), claim: vi.fn(), google: vi.fn() }));
vi.mock("@/services/paymentService", () => ({
  checkEmailExists: mocks.checkEmail,
  createAnonymousPixPayment: mocks.createPix,
  processAnonymousCardPayment: vi.fn(), claimPendingSubscription: mocks.claim, pollPendingApproved: vi.fn(),
}));
vi.mock("@/lib/pixels", () => ({ trackEvent: mocks.track, trackGoogleAdsConversion: mocks.google }));
vi.mock("@/lib/mercadoPagoLoader", () => ({ loadMercadoPagoSdk: vi.fn().mockRejectedValue(new Error("offline")) }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc, auth: { signInWithPassword: vi.fn().mockResolvedValue({ error: null }) } } }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));

function checkout(slug = "anual") {
  const plans = [
    { slug: "mensal", name: "Mensal", price: 19.9 },
    { slug: "semestral", name: "Semestral", price: 79.9 },
    { slug: "anual", name: "Anual", price: 99.9 },
  ];
  return render(<MemoryRouter><PublicCheckoutDialog open onOpenChange={vi.fn()} plan={plans.find((item) => item.slug === slug)!} plans={plans} onPlanChange={vi.fn()} /></MemoryRouter>);
}
function fill() {
  fireEvent.change(screen.getByLabelText("Nome completo"), { target: { value: "Maria Silva" } });
  fireEvent.change(screen.getByLabelText("CPF"), { target: { value: "52998224725" } });
  fireEvent.change(screen.getByLabelText("WhatsApp"), { target: { value: "11987654321" } });
  fireEvent.change(screen.getByLabelText("E-mail", { exact: true }), { target: { value: " maria@example.com " } });
  fireEvent.click(screen.getByRole("checkbox"));
}
beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); vi.clearAllMocks(); mocks.checkEmail.mockResolvedValue(false); });
afterEach(cleanup);

describe("Checkout público", () => {
  it("envia cadastro somente ao Google e só após criar a conta", async () => {
    mocks.createPix.mockResolvedValueOnce({ id: 42, status: "approved", pending_id: "pending", claim_token: "token" });
    mocks.claim.mockRejectedValueOnce(new Error("falha simulada")).mockResolvedValueOnce({ success: true, email: "test@example.invalid" });
    checkout(); fill();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Gerar QR Code PIX" }));
    const submit = await screen.findByRole("button", { name: /Criar conta e entrar/ });
    for (const input of document.querySelectorAll('input[type="password"]')) {
      fireEvent.change(input, { target: { value: "SenhaTeste123" } });
    }
    fireEvent.click(submit);
    await waitFor(() => expect(submit).toBeEnabled());
    expect(mocks.google).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(mocks.google).toHaveBeenCalledExactlyOnceWith("sign_up"));
    expect(mocks.track).not.toHaveBeenCalledWith("sign_up", expect.anything());
  });
  it("mostra o cupom após a espera e envia ao PIX o total confirmado no checkout", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({
      data: name === "get_campaign_coupon" ? { code: "CAMPANHA20", percent: 20 } : null,
      error: null,
    }));
    mocks.createPix.mockResolvedValueOnce({ id: 42, status: "pending", qr_code: "pix-code" });
    render(<MemoryRouter><PublicCheckoutDialog open variant="campaign" campaignCouponDelay={0.01}
      onOpenChange={vi.fn()} plan={{ slug: "anual", name: "Anual", price: 99.9 }} /></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Aplicar desconto" })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Aplicar desconto" }));
    expect(screen.getByRole("region", { name: "Resumo do pedido" })).toHaveTextContent("R$ 79,92");
    fill();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Gerar QR Code PIX" }));
    await waitFor(() => expect(mocks.createPix).toHaveBeenCalledWith(expect.objectContaining({
      coupon_code: "CAMPANHA20", expected_coupon_total: 79.92,
    })));
  });
  it.each([["anual", "R$ 99,90", "1 ano de acesso"], ["semestral", "R$ 79,90", "6 meses de acesso"], ["mensal", "R$ 19,90", "30 dias de acesso"]])("mantém o total e a duração do plano %s sem urgência artificial", (slug, total, duration) => {
    checkout(slug);
    const summary = screen.getByRole("region", { name: "Resumo do pedido" });
    expect(summary).toHaveTextContent(total);
    expect(summary).toHaveTextContent(duration);
    expect(summary).toHaveTextContent("7 dias corridos");
    expect(screen.queryByText(/desconto expira|14 pessoas/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("E-mail", { exact: true })).toHaveAttribute("autocomplete", "email");
    expect(screen.getAllByRole("textbox")[0]).toHaveAttribute("type", "email");
    expect(screen.getByRole("button", { name: `Continuar para pagamento • ${total}` })).toBeInTheDocument();
  });
  it("mostra erro persistente e permite repetir a verificação do e-mail", async () => {
    mocks.checkEmail.mockRejectedValueOnce(new Error("offline"));
    checkout(); fill();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível verificar seu e-mail");
    expect(mocks.track).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    expect(await screen.findByText("Escolha como pagar")).toBeInTheDocument();
    expect(mocks.checkEmail).toHaveBeenLastCalledWith("maria@example.com");
  });
  it("mantém os dados ao voltar e registra início de checkout uma vez", async () => {
    checkout(); fill();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    await screen.findByText("Escolha como pagar");
    expect(screen.getByRole("button", { name: "PIX" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Voltar aos dados" }));
    expect(screen.getByLabelText("Nome completo")).toHaveValue("Maria Silva");
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    await screen.findByText("Escolha como pagar");
    expect(mocks.track).toHaveBeenCalledTimes(1);
    expect(mocks.track).toHaveBeenCalledWith("initiate_checkout", expect.objectContaining({ value: 99.9, currency: "BRL", content_ids: ["anual"] }));
  });
  it("exibe PIX copia e cola sem declarar compra antes da aprovação", async () => {
    mocks.createPix.mockResolvedValue({ id: 42, status: "pending", qr_code: "pix-code", pending_id: "pending", claim_token: "token" });
    checkout(); fill();
    fireEvent.click(screen.getByRole("button", { name: /Continuar para pagamento/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Gerar QR Code PIX" }));
    expect(await screen.findByLabelText("Código copia e cola")).toHaveValue("pix-code");
    expect(screen.getByText(/No celular, copie o código/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.createPix).toHaveBeenCalledWith(expect.objectContaining({ plan: "anual" })));
    expect(mocks.track).not.toHaveBeenCalledWith("purchase", expect.anything());
    expect(screen.queryByText(/PIX expirado|Pague em at?/)).not.toBeInTheDocument();
  });
  it("mantém a ação móvel visível e configura teclado e preenchimento automático", () => {
    checkout("mensal");
    const footer = screen.getByTestId("mobile-checkout-footer");
    expect(footer).toHaveClass("sticky");
    expect(footer).toHaveTextContent("Pagamento processado pelo Mercado Pago • PIX ou cartão");
    expect(screen.getByLabelText("E-mail", { exact: true })).toHaveAttribute("autocomplete", "email");
    expect(screen.getByLabelText("Nome completo")).toHaveAttribute("autocomplete", "name");
    expect(screen.getByLabelText("CPF")).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("WhatsApp")).toHaveAttribute("inputmode", "numeric");
    expect(screen.getByLabelText("WhatsApp")).toHaveAttribute("autocomplete", "tel");
    fireEvent.click(screen.getByText(/Li e aceito os/));
    expect(screen.getByRole("checkbox")).toBeChecked();
  });
});
