import { expect, it } from "vitest";
import { limitBufferedArchive, MAX_BUFFERED_ZIP_BYTES, splitArchiveParts } from "./archiveParts";

const mib = 1024 * 1024;

it("divide por tamanho estimado e mantém a ordem e todas as faixas", () => {
  const tracks = [100, 100, 40, 0, 0, 0].map((size, id) => ({ id, fileSize: size * mib }));
  const parts = splitArchiveParts(tracks);
  expect(parts.map(part => part.map(track => track.id))).toEqual([[0], [1, 2, 3], [4, 5]]);
  expect(splitArchiveParts(Array.from({ length: 41 }, () => ({ fileSize: 1 }))).map(part => part.length)).toEqual([40, 1]);
});

it("cancela o stream ao ultrapassar o teto real, mesmo sem tamanho informado", async () => {
  const chunk = new Uint8Array(mib);
  const stream = new ReadableStream<Uint8Array>({ pull: controller => controller.enqueue(chunk) });
  const reader = limitBufferedArchive(stream).getReader();
  for (let offset = 0; offset < MAX_BUFFERED_ZIP_BYTES; offset += mib) {
    await expect(reader.read()).resolves.toMatchObject({ done: false });
  }
  await expect(reader.read()).rejects.toThrow("limite de memória");
});
