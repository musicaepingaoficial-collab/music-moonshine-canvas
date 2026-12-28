import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import FinalizarCadastroPage from "./FinalizarCadastroPage";

const mocks = vi.hoisted(() => ({ claim: vi.fn(), google: vi.fn(), signIn: vi.fn() }));
vi.mock("@/services/paymentService", () => ({ claimPendingSubscription: mocks.claim }));
vi.mock("@/lib/pixels", () => ({ trackGoogleAdsConversion: mocks.google }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { signInWithPassword: mocks.signIn } } }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("envia cadastro pelo link quando a conta foi criada, mesmo se o login automático falhar", async () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "approved" }) }));
  mocks.claim.mockResolvedValue({ success: true, email: "teste@example.invalid" });
  mocks.signIn.mockResolvedValue({ error: new Error("falha simulada") });
  render(<MemoryRouter initialEntries={["/finalizar-cadastro?token=teste"]}><FinalizarCadastroPage /></MemoryRouter>);
  const submit = await screen.findByRole("button", { name: "Criar senha e entrar" });
  expect(mocks.google).not.toHaveBeenCalled();
  for (const label of ["Senha", "Confirmar senha"]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value: "SenhaTeste123" } });
  }
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(submit);
  await waitFor(() => expect(mocks.google).toHaveBeenCalledExactlyOnceWith("sign_up"));
});
