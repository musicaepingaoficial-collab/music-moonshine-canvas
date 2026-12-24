import { useState } from "react";
import { Button } from "@/components/ui/button";
import { splitArchiveParts } from "@/lib/archiveParts";
import type { DownloadArchiveItem } from "@/services/zipService";

export function ArchivePartPicker({ items, name, onDownload }: {
  items: DownloadArchiveItem[];
  name: string;
  onDownload: (items: DownloadArchiveItem[], name: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const parts = splitArchiveParts(items);
  if (!parts.length) return null;
  const selected = Math.min(index, parts.length - 1);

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
      <Button type="button" variant="outline" className="w-full"
        onClick={() => onDownload(parts[selected], `${name} - parte ${selected + 1} de ${parts.length}`)}>
        Baixar parte {selected + 1}
      </Button>
    </div>
  );
}
