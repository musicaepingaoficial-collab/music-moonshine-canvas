const storagePrefix = "https://zsquzchwxnsuysfrlngt.supabase.co/storage/v1/object/public/repertorio-covers/";
const bundledCovers: Record<string, string> = {
  "9ea85875-3b5d-49ef-9aad-5e47ba3d1d27.png?t=1796004704575": "9ea85875-3b5d-49ef-9aad-5e47ba3d1d27-7cd09c6ece6c3d10",
  "73fc1b4a-217c-4db8-8a5f-2724ea525eb0.png?t=1797911959683": "73fc1b4a-217c-4db8-8a5f-2724ea525eb0-ee516351bf684bde",
  "bcaecebe-55be-4bb4-8723-18c602892be4.png?t=1797929191951": "bcaecebe-55be-4bb4-8723-18c602892be4-d7053d08a22016a2",
  "0c1663f0-74e2-4bfc-a96f-647108bf9150.png?t=1796659674699": "0c1663f0-74e2-4bfc-a96f-647108bf9150-3188c9e0a6bfe83c",
};

export function repertoireCoverImage(url: string, sizes = "(max-width: 640px) 256px, 320px") {
  const bundled = url.startsWith(storagePrefix) ? bundledCovers[url.slice(storagePrefix.length)] : undefined;
  const prefix = bundled ? `/repertoire-covers/${bundled}`
    : url.startsWith(storagePrefix) && /\/v\d+-[\w-]+-640\.webp$/.test(url) ? url.slice(0, -9) : undefined;
  if (!prefix) return { src: url };
  return { src: `${prefix}-640.webp`, srcSet: `${prefix}-320.webp 320w, ${prefix}-640.webp 640w`, sizes };
}

export async function buildRepertoireCoverVariants(file: File) {
  const image = await createImageBitmap(file);
  try {
    return await Promise.all([320, 640].map(async width => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = Math.max(1, Math.round(width * image.height / image.width));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Não foi possível otimizar a capa.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const encode = (quality: number) => new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
          if (blob?.type === "image/webp") resolve(blob);
          else reject(new Error("Não foi possível gerar a capa WebP neste navegador."));
        }, "image/webp", quality);
      });
      const initial = await encode(0.85);
      const blob = initial.size <= 200_000 ? initial : await encode(0.75);
      return { width, blob };
    }));
  } finally {
    image.close();
  }
}
