import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("reprodução de áudio no PWA", () => {
  const playerSource = readFileSync(resolve(process.cwd(), "src/stores/playerStore.ts"), "utf8");
  const driveSource = readFileSync(resolve(process.cwd(), "supabase/functions/google-drive/index.ts"), "utf8");

  it("não carrega a música inteira em um Blob na memória", () => {
    expect(playerSource).not.toContain("await res.blob()")
    expect(playerSource).toContain('action: "stream-url"');
  });

  it("encaminha requisições HTTP Range para o Google Drive", () => {
    expect(driveSource).toContain('req.headers.get("range")');
    expect(driveSource).toContain('"Accept-Ranges": "bytes"');
    expect(driveSource).toContain('"Content-Range"');
  });

  it("renova o link temporário e preserva a posição ao recuperar uma falha", () => {
    expect(playerSource).toContain("recoverCurrentTrack");
    expect(playerSource).toContain("resumeAtSeconds");
    expect(playerSource).not.toContain("!state.isLoading && retries < 1");
  });

  it("detecta reprodução travada e tenta recuperar sem depender do evento error", () => {
    expect(playerSource).toContain("STALL_TIMEOUT_MS");
    expect(playerSource).toContain("player:recovering");
    expect(playerSource).toContain("el.onstalled");
    expect(playerSource).toContain("el.onwaiting");
  });
});
