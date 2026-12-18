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
  ? { data: mocks.plansError ? [] : [{ id: "m", slug: "mensal", name: "Mensal", price: 19.9 }, { id: "s", slug: "semestral", name: "Semestral", price: 79.9 }, { id: "a", slug: "anual", name: "Anual", price: 99.9 }], isLoading: false, isError: mocks.plansError, refetch: mocks.refetch }
  : { data: [{ id: "r1", name: "OUTUBRO", cover_url: "/outubro.webp", created_at: "2026-10-31", badge_text: null, badge_bg_color: null, badge_text_color: null, track_count: 4921, track_examples: ["01. Artista — Música", "Desconhecido — Faixa", "Cantor — Sucesso"] }], isLoading: false } }));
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
  fireEvent.click(screen.getByRole("button", { name: "Começar com o mensal" }));
  expect(await screen.findByRole("dialog", { name: "Checkout Mensal" })).toBeInTheDocument();
  expect(mocks.track).toHaveBeenCalledWith("add_to_cart", expect.objectContaining({ value: 19.9, content_ids: ["mensal"] }));
});
it("registra uma visualização da página de vendas com os parâmetros do catálogo", () => {
  landing();
  expect(mocks.track).toHaveBeenCalledTimes(1);
  expect(mocks.track).toHaveBeenCalledWith("view_content", {
    content_ids: ["planos"],
    content_type: "product",
    content_category: "landing",
    content_name: "Página de vendas",
    value: 19.9,
    currency: "BRL",
  });
});
it("oferece recuperação quando os planos não carregam", () => {
  mocks.plansError = true; landing();
  expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os planos");
  fireEvent.click(screen.getByRole("button", { name: "Carregar planos" }));
  expect(mocks.refetch).toHaveBeenCalledOnce();
});
it("apresenta a oferta mobile com os três planos confirmados", () => {
  landing();
  expect(screen.getByRole("heading", { name: /Repertórios atualizados para ouvir e baixar em MP3/ })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Começar com o mensal" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Assinar o semestral" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Assinar o anual" })).toBeInTheDocument();
  expect(screen.getByText("R$ 13,32/mês")).toBeInTheDocument();
  expect(screen.getByText("R$ 8,33/mês")).toBeInTheDocument();
  expect(screen.getByText(/Economize R\$ 39,50/)).toBeInTheDocument();
  expect(screen.getByText(/Economize R\$ 138,90/)).toBeInTheDocument();
  expect(screen.getByText(/Discografias completas inclusas/)).toBeInTheDocument();
  expect(screen.queryByText("Discografias não inclusas")).not.toBeInTheDocument();
  expect(screen.getAllByText(/a partir de R\$ 19,90/i)).toHaveLength(1);
  expect(screen.getAllByText("Sem renovação automática").length).toBeGreaterThan(0);
});
it("responde somente o FAQ confirmado", () => {
  landing();
  fireEvent.click(screen.getByRole("button", { name: "Qual é a qualidade dos MP3?" }));
  expect(screen.getAllByText(/128 kbps e 320 kbps/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Em quantos aparelhos posso usar?" }));
  expect(screen.getByText(/um aparelho por vez/)).toBeInTheDocument();
});
it("mostra os exemplos recentes limpos e com contagem brasileira", () => {
  landing();
  expect(screen.getByText(/4\.921 faixas/)).toBeInTheDocument();
  expect(screen.getByText("Artista — Música")).toBeInTheDocument();
  expect(screen.getByText("Cantor — Sucesso")).toBeInTheDocument();
  expect(screen.queryByText(/Desconhecido/)).not.toBeInTheDocument();
  expect(screen.queryByText(/01\./)).not.toBeInTheDocument();
});
it("inclui as dúvidas operacionais confirmadas", () => {
  landing();
  expect(screen.getByRole("button", { name: "Posso passar as músicas para um pendrive?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Como recebo o acesso e crio minha senha?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Funciona no celular?" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Como funciona a garantia de 7 dias?" })).toBeInTheDocument();
});
