import { useState } from "react";
import { Button } from "@/components/ui/button";
import { estimateArchiveBytes, MAX_BUFFERED_ZIP_BYTES, splitArchiveParts } from "@/lib/archiveParts";
import { hasFileSystemAccess, type DownloadArchiveItem } from "@/services/zipService";

export function ArchivePartPicker({ items, name, onDownload }: {
  items: DownloadArchiveItem[];
  name: string;
  onDownload: (items: DownloadArchiveItem[], name: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const parts = splitArchiveParts(items);
  if (!parts.length) return null;
  const selected = Math.min(index, parts.length - 1);
  const directToDisk = hasFileSystemAccess();
  const exceedsMemoryEstimate = estimateArchiveBytes(parts[selected]) > MAX_BUFFERED_ZIP_BYTES;

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <label className="block text-sm font-medium">
        Baixar em partes
        <select
          className="mt-2 block min-h-11 w-full rounded-md border bg-background px-2"
          value={selected} onChange={event => setIndex(Number(event.target.value))}
        >
          {parts.map((part, partIndex) => (
            <option key={partIndex} value={partIndex}>Parte {partIndex + 1} de {parts.length} ({part.length} faixas)</option>
          ))}
        </select>
      </label>
      {exceedsMemoryEstimate && !directToDisk && <p className="text-sm text-muted-foreground">
        Esta parte pode ser grande demais para a memória deste navegador. Use o Chrome ou Edge no computador para salvar no disco, ou o ZIP pronto quando disponível.
      </p>}
      <Button type="button" variant="outline" className="w-full"
        onClick={() => onDownload(parts[selected], `${name} - parte ${selected + 1} de ${parts.length}`)}>
        {directToDisk && exceedsMemoryEstimate ? "Salvar no disco — parte" : "Baixar parte"} {selected + 1}
      </Button>
    </div>
  );
}

export function ArchiveDownloadOptions({ items, name, onDownload, onComplete, loadingComplete }: {
  items: DownloadArchiveItem[];
  name: string;
  onDownload: (items: DownloadArchiveItem[], name: string) => void;
  onComplete?: () => void;
  loadingComplete?: boolean;
}) {
  const [mode, setMode] = useState<"complete" | "parts" | null>(null);
  const completeAvailable = Boolean(onComplete);

  return (
    <div className="space-y-3">
      <fieldset className="space-y-2" disabled={loadingComplete}>
        <legend className="mb-2 text-sm font-semibold">Como você quer baixar?</legend>
        <label className={`flex items-start gap-3 rounded-lg border p-3 ${mode === "complete" ? "border-primary bg-primary/10" : ""} ${completeAvailable ? "cursor-pointer" : "opacity-60"}`}>
          <input className="mt-1 accent-primary" type="radio" name="archive-download-mode" checked={mode === "complete"}
            disabled={!completeAvailable} onChange={() => setMode("complete")} />
          <span className="min-w-0">
            <span className="block font-semibold">ZIP completo</span>
            <span className="block text-sm text-muted-foreground">
              {completeAvailable ? "Todas as faixas em um único arquivo ZIP." : "Indisponível neste navegador. Escolha baixar em partes."}
            </span>
          </span>
        </label>
        <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${mode === "parts" ? "border-primary bg-primary/10" : ""}`}>
          <input className="mt-1 accent-primary" type="radio" name="archive-download-mode" checked={mode === "parts"}
            onChange={() => setMode("parts")} />
          <span className="min-w-0">
            <span className="block font-semibold">Baixar em partes</span>
            <span className="block text-sm text-muted-foreground">Baixe um ZIP por vez. Escolha qual parte baixar.</span>
          </span>
        </label>
      </fieldset>
      {mode === "parts" && <ArchivePartPicker items={items} name={name} onDownload={onDownload} />}
      {mode === "complete" && <Button className="w-full" type="button" disabled={loadingComplete || !completeAvailable} onClick={onComplete}>
        {loadingComplete ? "Preparando download…" : "Baixar ZIP completo"}
      </Button>}
    </div>
  );
}
