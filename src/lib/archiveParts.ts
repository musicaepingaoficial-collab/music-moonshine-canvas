export const MAX_BUFFERED_ZIP_BYTES = 256 * 1024 * 1024;
const TARGET_PART_BYTES = 192 * 1024 * 1024;
const UNKNOWN_TRACK_BYTES = 32 * 1024 * 1024;

export function splitArchiveParts<T extends { fileSize?: number | null }>(items: T[]): T[][] {
  const parts: T[][] = [];
  let part: T[] = [];
  let bytes = 0;
  for (const item of items) {
    const size = item.fileSize && item.fileSize > 0 ? item.fileSize : UNKNOWN_TRACK_BYTES;
    if (part.length && (bytes + size > TARGET_PART_BYTES || part.length >= 40)) {
      parts.push(part);
      part = [];
      bytes = 0;
    }
    part.push(item);
    bytes += size;
  }
  if (part.length) parts.push(part);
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
