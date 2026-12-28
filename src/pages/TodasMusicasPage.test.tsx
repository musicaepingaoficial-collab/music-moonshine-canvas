import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TodasMusicasPage from "./TodasMusicasPage";
import { usePlayerStore, type QueuePage } from "@/stores/playerStore";
import type { Musica } from "@/types/database";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
vi.mock("@/components/music/MusicCard", () => ({
  MusicCard: ({ title }: { title: string }) => <div>{title}</div>,
}));

afterEach(cleanup);

const track = (id: string): Musica => ({
  id, title: id, artist: "Artista", cover_url: null, file_url: null, drive_id: null,
  subfolder: null, file_size: null, duration: 0, categoria_id: null, created_at: "",
});

it("busca apenas 24 faixas por página e reinicia na primeira página ao filtrar", async () => {
  rpc.mockImplementation(async (name, args) => ({
    data: name === "catalog_track_count" ? (args.p_search ? 1 : 54)
      : args.p_search ? [track("Resultado do filtro")] : Array.from({ length: 24 }, (_, index) => track(`Faixa ${args.p_offset + index + 1}`)),
    error: null,
  }));
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  try {
    render(<QueryClientProvider client={queryClient}><TodasMusicasPage /></QueryClientProvider>);
    await screen.findByText("Faixa 24");
    expect(screen.queryByText("Faixa 25")).not.toBeInTheDocument();
    fireEvent.click(await screen.findByText("2", { selector: "a" }));
    await screen.findByText("Faixa 25");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "filtro" } });
    await screen.findByText("Resultado do filtro");
    expect(rpc.mock.calls.filter(([name]) => name === "catalog_track_page").map(([, args]) => (
      [args.p_offset, args.p_limit, args.p_search]
    ))).toEqual([[0, 24, ""], [24, 24, ""], [0, 24, "filtro"]]);
  } finally {
    scroll.mockRestore();
    queryClient.clear();
  }
});

it("carrega a próxima página da reprodução só depois da última faixa", async () => {
  const before = usePlayerStore.getState();
  const first = track("1"), last = track("24"), next = track("25");
  const loader = vi.fn().mockResolvedValue({ page: 2, tracks: [next] });
  const queuePage: QueuePage = { page: 1, load: loader };
  const play = vi.fn();
  try {
    usePlayerStore.setState({ currentTrack: first, queue: [first, last], queuePage, play });
    usePlayerStore.getState().next();
    expect(play).toHaveBeenCalledWith(last);
    expect(loader).not.toHaveBeenCalled();
    usePlayerStore.setState({ currentTrack: last });
    usePlayerStore.getState().next();
    await waitFor(() => expect(play).toHaveBeenLastCalledWith(next, [next], { queuePage: { page: 2, load: loader } }));
  } finally {
    usePlayerStore.setState(before);
  }
});
