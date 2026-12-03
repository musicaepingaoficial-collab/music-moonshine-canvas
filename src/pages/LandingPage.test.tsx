import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LandingPage from "./LandingPage";

const mocks = vi.hoisted(() => ({ refetch: vi.fn(), track: vi.fn(), plansError: false }));
vi.mock("@/hooks/useUser", () => ({ useAuth: () => ({ user: null, loading: false }) }));
vi.mock("@/hooks/useSiteSettings", () => ({ useSiteSettings: () => ({ data: {} }) }));
vi.mock("@/lib/pixels", () => ({ trackEvent: mocks.track }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ insert: () => ({ select: async () => ({ error: null, data: [] }) }) }) } }));
vi.mock("@tanstack/react-query", () => ({ useQuery: ({ queryKey }: { queryKey: string[] }) => queryKey[0] === "public-planos"
  ? { data: mocks.plansError ? [] : [{ id: "m", slug: "mensal", name: "Mensal", price: 19.9 }, { id: "a", slug: "anual", name: "Anual", price: 97 }], isLoading: false, isError: mocks.plansError, refetch: mocks.refetch }
  : { data: [], isLoading: false } }));
vi.mock("framer-motion", async () => {
  const { createElement } = await import("react");
  return { motion: { div: ({ children, initial, animate, whileInView, viewport, transition, ...props }: Record<string, unknown>) => createElement("div", props, children as React.ReactNode) } };
});
vi.mock("@/components/subscription/PublicCheckoutDialog", () => ({ PublicCheckoutDialog: ({ onOpenChange, plan }: { onOpenChange: (open: boolean) => void; plan: { name: string } }) => <div role="dialog" aria-label={`Checkout ${plan.name}`}><button onClick={() => onOpenChange(false)}>Fechar checkout</button></div> }));
beforeEach(() => { mocks.plansError = false; vi.clearAllMocks(); window.history.replaceState(null, "", "/"); });
afterEach(cleanup);
function landing() { render(<MemoryRouter><LandingPage /></MemoryRouter>); }
it("permite fechar checkout aberto pela URL sem reabrir automaticamente", async () => {
  window.history.replaceState(null, "", "/?checkout=anual");
  landing();
  expect(await screen.findByRole("dialog", { name: "Checkout Anual" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar checkout" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Escolher plano mensal" }));
  expect(await screen.findByRole("dialog", { name: "Checkout Mensal" })).toBeInTheDocument();
  expect(mocks.track).toHaveBeenCalledWith("add_to_cart", expect.objectContaining({ value: 19.9, content_ids: ["mensal"] }));
});
it("oferece recuperação quando os planos não carregam", () => {
  mocks.plansError = true; landing();
  expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os planos");
  fireEvent.click(screen.getByRole("button", { name: "Carregar planos" }));
  expect(mocks.refetch).toHaveBeenCalledOnce();
});
it("explica o total anual e as formas de pagamento disponíveis", () => {
  landing();
  expect(screen.getByText(/Total de R\$ 97,00 pelo ano/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Quais formas de pagamento?" }));
  expect(screen.getByText(/PIX e cartão de crédito pelo Mercado Pago/)).toBeInTheDocument();
  expect(screen.queryByText(/Acesso liberado em segundos/)).not.toBeInTheDocument();
});
