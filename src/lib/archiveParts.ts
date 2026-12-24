export const MAX_BUFFERED_ZIP_BYTES = 256 * 1024 * 1024;
const TARGET_PART_BYTES = 192 * 1024 * 1024;
const UNKNOWN_TRACK_BYTES = 32 * 1024 * 1024;
const MAX_PARTS = 5;

export function estimateArchiveBytes(items: readonly { fileSize?: number | null }[]) {
  return items.reduce((bytes, item) => bytes + trackBytes(item), 0);
}

function trackBytes(item: { fileSize?: number | null }) {
  const size = item.fileSize ?? 0;
  return size > 0 && Number.isFinite(size) ? size : UNKNOWN_TRACK_BYTES;
}

export function splitArchiveParts<T extends { fileSize?: number | null }>(items: T[]): T[][] {
  if (!items.length) return [];
  const totalBytes = estimateArchiveBytes(items);
  const partCount = Math.min(MAX_PARTS, items.length, Math.ceil(totalBytes / TARGET_PART_BYTES));
  const parts: T[][] = [];
  let start = 0;
  let remainingBytes = totalBytes;
  for (let remaining = partCount; remaining > 1; remaining--) {
    const target = remainingBytes / remaining;
    const lastEnd = items.length - remaining + 1;
    let end = start + 1;
    let bytes = trackBytes(items[start]);
    while (end < lastEnd) {
      const next = trackBytes(items[end]);
      if (Math.abs(bytes - target) <= Math.abs(bytes + next - target)) break;
      bytes += next;
      end++;
    }
    parts.push(items.slice(start, end));
    start = end;
    remainingBytes -= bytes;
  }
  parts.push(items.slice(start));
  return parts;
}

export function limitBufferedArchive(stream: ReadableStream<Uint8Array>) {
  let bytes = 0;
  return stream.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BUFFERED_ZIP_BYTES) {
        throw new Error("O ZIP ultrapassou o limite de memória. Baixe em partes menores ou use o Chrome ou Edge para salvar direto no disco.");
      }
      controller.enqueue(chunk);
    },
  }));
}
