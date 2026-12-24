import { expect, it, vi } from "vitest";
import { downloadMultiple } from "./zipService";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "test" } } }) } },
}));
vi.mock("@/lib/playbackRuntime", () => ({ isPlaybackActive: () => true }));

it("repete respostas truncadas e finaliza o ZIP com a lista de faixas pendentes", async () => {
  vi.useFakeTimers();
  const attempts = new Map<string, number>();
  const chunks: Uint8Array[] = [];
  const files = ["inicio", "recuperada", "pendente", "fim"];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    if (body.musicaIds) {
      return Response.json({ files: files.map(id => ({ id, title: id, artist: "Artista", url: id, subfolder: null })) });
    }
    const id: string = body.fileId;
    const attempt = (attempts.get(id) ?? 0) + 1;
    attempts.set(id, attempt);
    if (id === "pendente" || (id === "recuperada" && attempt === 1)) {
      let started = false;
      return new Response(new ReadableStream({
        pull(controller) {
          if (started) controller.error(new Error("Conexão interrompida"));
          else {
            started = true;
            controller.enqueue(new Uint8Array([1]));
          }
        },
      }));
    }
    return new Response("FAIXA COMPLETA");
  }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const pending = downloadMultiple(files, "teste", undefined, {
      createWritable: async () => new WritableStream<Uint8Array>({ write: chunk => { chunks.push(chunk); } }),
    });
    const resultPromise = expect(pending).resolves.toMatchObject({
      downloaded: 3, failed: 1, failedFiles: ["Artista - pendente"],
    });
    await vi.runAllTimersAsync();
    await resultPromise;
    expect(attempts.get("recuperada")).toBe(2);
    expect(attempts.get("pendente")).toBe(4);
    const zip = Buffer.concat(chunks);
    expect(zip.includes("Artista - recuperada.mp3")).toBe(true);
    expect(zip.includes("Artista - fim.mp3")).toBe(true);
    expect(zip.includes("Artista - pendente.mp3")).toBe(false);
    expect(zip.includes("FAIXAS PENDENTES.txt")).toBe(true);
    expect(zip.includes("- Artista - pendente")).toBe(true);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
