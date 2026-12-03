import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CheckoutPresence } from "./CheckoutPresence";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
const id = "11111111-1111-4111-8111-111111111111";
const token = "22222222-2222-4222-8222-222222222222";
beforeEach(() => {
  rpc.mockReset();
  sessionStorage.clear();
  vi.stubGlobal("crypto", { randomUUID: () => id });
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it("mostra apenas a contagem real devolvida pelo servidor e reutiliza o segredo", async () => {
  rpc.mockResolvedValue({ data: { token, active_count: 3 }, error: null });
  const view = render(<CheckoutPresence active />);
  expect(await screen.findByRole("status")).toHaveTextContent("3 sessões de checkout ativas nos últimos 90 segundos.");
  expect(rpc).toHaveBeenCalledWith("heartbeat_checkout_presence", { p_session_id: id, p_token: undefined });
  view.unmount();
  render(<CheckoutPresence active />);
  await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("heartbeat_checkout_presence", { p_session_id: id, p_token: token }));
  expect(JSON.parse(sessionStorage.getItem("checkout-presence-session")!)).toEqual({ id, token });
});

it.each([
  { data: { token, active_count: 0 }, error: null },
  { data: { token, active_count: 1 }, error: null },
  { data: null, error: { message: "offline" } },
  { data: { token, active_count: "3" }, error: null },
])("oculta a mensagem com zero, abaixo do limiar ou erro: %j", async (response) => {
  rpc.mockResolvedValue(response);
  render(<CheckoutPresence active />);
  await waitFor(() => expect(rpc).toHaveBeenCalledOnce());
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});

it("interrompe presença ao fechar e limpa mensagem antiga quando uma atualização falha", async () => {
  vi.useFakeTimers();
  rpc.mockResolvedValueOnce({ data: { token, active_count: 2 }, error: null }).mockRejectedValue(new Error("offline"));
  const view = render(<CheckoutPresence active />);
  await act(async () => {});
  expect(screen.getByRole("status")).toHaveTextContent("2 sessões");
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  view.rerender(<CheckoutPresence active={false} />);
  await act(async () => { await vi.advanceTimersByTimeAsync(90_000); });
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("não registra presença de abas ocultas", async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  render(<CheckoutPresence active />);
  await act(async () => {});
  expect(rpc).not.toHaveBeenCalled();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
});
