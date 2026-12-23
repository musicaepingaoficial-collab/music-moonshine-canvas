import { afterEach, expect, it, vi } from "vitest";
import { promptIOSFileSave } from "./iosFileSave";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("oferece um link tocável com nome de arquivo e libera o ZIP se o cliente fechar sem baixar", async () => {
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL });
  const prototype = HTMLDialogElement.prototype;
  vi.stubGlobal("HTMLDialogElement", HTMLDialogElement);
  const original = Object.getOwnPropertyDescriptor(prototype, "showModal");
  Object.defineProperty(prototype, "showModal", { configurable: true, value() {} });
  try {
    const result = promptIOSFileSave(new Blob(["fixture"]), "Repertório.zip");
    const dialog = document.querySelector("dialog")!;
    expect(dialog.querySelector("a")?.download).toBe("Repertório.zip");
    dialog.dispatchEvent(new Event("close"));
    await expect(result).resolves.toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(document.querySelector("dialog")).toBeNull();
  } finally {
    if (original) Object.defineProperty(prototype, "showModal", original);
    else Reflect.deleteProperty(prototype, "showModal");
  }
});
