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
