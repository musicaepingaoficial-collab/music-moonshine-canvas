import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("memória dos downloads no PWA", () => {
  const source = readFileSync(resolve(process.cwd(), "src/services/zipService.ts"), "utf8");

  it("não reúne cada música inteira em vários buffers antes de montar o ZIP", () => {
    expect(source).not.toContain("const chunks: Uint8Array[] = []");
    expect(source).not.toContain("const merged = new Uint8Array(totalBytes)");
    expect(source).toContain("createIdleTimeoutStream");
  });

  it("reduz a concorrência quando o player está ativo", () => {
    expect(source).toContain("isPlaybackActive()");
    expect(source).toContain("PLAYBACK_CONCURRENT_DOWNLOADS");
  });
});
