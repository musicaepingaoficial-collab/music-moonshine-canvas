import { describe, expect, it } from "vitest";
import { classifyDownloadError } from "./downloadDiagnostics";

describe("classifyDownloadError", () => {
  it("identifica falha na gravação final do ZIP", () => {
    const result = classifyDownloadError(new DOMException("Write failed", "NotAllowedError"), "saving");

    expect(result.code).toBe("write_permission_denied");
    expect(result.message).toContain("salvar o arquivo ZIP");
  });

  it("identifica interrupção de rede", () => {
    const result = classifyDownloadError(new TypeError("Failed to fetch"), "downloading");

    expect(result.code).toBe("network_interrupted");
    expect(result.message).toContain("conexão");
  });
});
