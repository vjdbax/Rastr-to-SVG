export interface LoadedRasterImage {
  name: string;
  srcUrl: string;
  naturalWidth: number;
  naturalHeight: number;
  traceWidth: number;
  traceHeight: number;
  rgba: Uint8ClampedArray;
}

export async function loadRasterFromUrl(
  url: string,
  name: string,
  maxTraceDimension = 480
): Promise<LoadedRasterImage> {
  const img = new Image();
  img.crossOrigin = 'anonymous';

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error(`Не удалось загрузить изображение: ${name}`));
    img.src = url;
  });

  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const scale = Math.min(1, maxTraceDimension / Math.max(naturalWidth, naturalHeight));
  const traceWidth = Math.max(16, Math.round(naturalWidth * scale));
  const traceHeight = Math.max(16, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = traceWidth;
  canvas.height = traceHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D контекст недоступен');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, traceWidth, traceHeight);
  const imageData = ctx.getImageData(0, 0, traceWidth, traceHeight);

  return {
    name,
    srcUrl: url,
    naturalWidth,
    naturalHeight,
    traceWidth,
    traceHeight,
    rgba: imageData.data,
  };
}

export async function loadRasterFromFile(
  file: File,
  maxTraceDimension = 480
): Promise<LoadedRasterImage> {
  const objectUrl = URL.createObjectURL(file);
  return loadRasterFromUrl(objectUrl, file.name, maxTraceDimension);
}
