export function isIOSFileSave() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (/Mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1);
}

export function promptIOSFileSave(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  const url = URL.createObjectURL(blob);
  const dialog = document.createElement("dialog");
  dialog.className = "fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-xl border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/60";
  dialog.setAttribute("aria-label", "Salvar arquivo no iPhone");
  const title = document.createElement("h2");
  title.className = "text-lg font-semibold";
  title.textContent = "Arquivo pronto para salvar";
  const instructions = document.createElement("p");
  instructions.className = "my-3 break-words text-sm text-muted-foreground";
  instructions.textContent = `${name} — No menu Compartilhar, escolha Salvar em Arquivos. Pelo Safari, procure o download no app Arquivos → Explorar → Downloads.`;
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  const actions = document.createElement("div");
  actions.className = "flex flex-wrap items-center gap-3";
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.className = "inline-flex min-h-11 items-center rounded-md border px-3 text-sm";
  link.textContent = "Baixar arquivo";
  const close = document.createElement("button");
  close.className = "min-h-11 px-2 text-sm";
  close.textContent = "Fechar";
  let handedOff = false;

  if (navigator.share && navigator.canShare?.({ files: [file] })) {
    const share = document.createElement("button");
    share.className = "min-h-11 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground";
    share.textContent = "Compartilhar / Salvar";
    share.onclick = async () => {
      share.disabled = true;
      try {
        await navigator.share({ files: [file] });
        handedOff = true;
        if (dialog.open) dialog.close();
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          status.textContent = "Não foi possível abrir o compartilhamento. Tente Baixar arquivo.";
        }
      } finally {
        share.disabled = false;
      }
    };
    actions.append(share);
  }

  link.onclick = () => {
    handedOff = true;
    status.textContent = "Confira os Downloads no Safari ou no app Arquivos.";
  };
  close.onclick = () => dialog.close();
  actions.append(link, close);
  dialog.append(title, instructions, actions, status);
  return new Promise((resolve, reject) => {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (handedOff) window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      else URL.revokeObjectURL(url);
      resolve(handedOff);
    }, { once: true });
    document.body.append(dialog);
    try {
      dialog.showModal();
    } catch (error) {
      dialog.remove();
      URL.revokeObjectURL(url);
      reject(error);
    }
  });
}
