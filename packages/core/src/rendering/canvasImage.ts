/** Provides canvas png for canvas image. */

export async function canvasPng(base: HTMLCanvasElement, overlay?: HTMLCanvasElement): Promise<Blob> {
  if (!base.width || !base.height) throw new Error('The chart has no rendered surface.');
  const image = base.ownerDocument.createElement('canvas');
  image.width = base.width;
  image.height = base.height;
  try {
    const ctx = image.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is unavailable.');
    ctx.drawImage(base, 0, 0);
    if (overlay?.width && overlay.height) ctx.drawImage(overlay, 0, 0, image.width, image.height);
    return await new Promise<Blob>((resolve, reject) => image.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed.')), 'image/png',
    ));
  } finally {
    image.width = 0;
    image.height = 0;
  }
}
