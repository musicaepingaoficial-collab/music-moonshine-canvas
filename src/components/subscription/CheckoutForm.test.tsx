import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CheckoutForm } from "./CheckoutForm";

const mocks = vi.hoisted(() => ({ createPix: vi.fn(), status: vi.fn(), track: vi.fn(), google: vi.fn() }));
vi.mock("@/services/paymentService", () => ({
  createPixPayment: mocks.createPix, getPaymentStatusById: mocks.status, processTransparentPayment: vi.fn(),
}));
vi.mock("@/services/couponService", () => ({ validateCoupon: vi.fn() }));
vi.mock("@/lib/mercadoPagoLoader", () => ({ loadMercadoPagoSdk: vi.fn().mockRejectedValue(new Error("SDK simulado")) }));
vi.mock("@/hooks/useUser", () => ({ useAuth: () => ({ user: { id: "fake" } }) }));
vi.mock("@/lib/pixels", () => ({ trackEvent: mocks.track, trackGoogleAdsConversion: mocks.google }));

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("registra a aprovação automática do Pix só no Google e usa o mesmo ID do fluxo manual", async () => {
  vi.useFakeTimers();
  mocks.createPix.mockResolvedValue({ id: 42, status: "pending", qr_code: "simulado" });
  mocks.status.mockResolvedValue({ status: "approved" });
  const success = vi.fn();
  render(<CheckoutForm planSlug="mensal" planName="Mensal" planPrice={19.9}
    prefill={{ fullName: "Pessoa Teste", cpf: "52998224725", email: "teste@example.invalid", whatsapp: "11987654321" }}
    onBack={vi.fn()} onSuccess={success} />);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Garantir Meu Acesso/ })));
  expect(mocks.createPix).toHaveBeenCalledTimes(1);
  expect(mocks.google).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(21000); });
  expect(success).toHaveBeenCalledTimes(1);
  expect(mocks.google).toHaveBeenCalledExactlyOnceWith("purchase", {
    value: 19.9, currency: "BRL", transaction_id: "42",
  });
  expect(mocks.track.mock.calls.some(([event]) => event === "purchase")).toBe(false);
  await act(async () => fireEvent.click(screen.getByRole("button", { name: /Já paguei/ })));
  expect(mocks.track).toHaveBeenCalledWith("purchase", expect.objectContaining({ transaction_id: "42" }));
});
