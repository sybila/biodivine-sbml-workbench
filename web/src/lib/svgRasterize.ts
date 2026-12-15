/**
 * The SVG → PNG rasteriser (task C7; workbench spec section 8 F-NET: "Export the view as SVG and
 * PNG"). The PNG export rasterises the SAME SVG the SVG export produces (decision D38): the two
 * exports cannot drift, and neither depends on the canvas renderer's internals.
 *
 * The rasterisation path: the SVG text becomes a `data:image/svg+xml` URL (the CSP already allows
 * `img-src data:` — `web/index.html`), an `Image` decodes it, a canvas at `scale`× the SVG's
 * size draws it, and `canvas.toBlob` answers the PNG. A `data:` URL image is same-origin, so the
 * canvas is never tainted and `toBlob` works.
 */

/** Rasterises an SVG document to a PNG blob. `width`/`height` are the SVG's intrinsic size (the
 *  serializer reports them); `scale` multiplies the raster resolution (2× by default — a retina-
 *  sharp export without a huge file). Rejects when the browser cannot decode the SVG or the
 *  canvas refuses to encode (the caller surfaces the failure honestly, never silently). */
export function rasterizeSvgToPngBlob(
  svgText: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('the browser could not decode the exported SVG'));
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        const context = canvas.getContext('2d');
        if (context === null) {
          reject(new Error('the browser refused a 2D canvas context'));
          return;
        }
        context.scale(scale, scale);
        context.drawImage(image, 0, 0, width, height);
        canvas.toBlob((blob) => {
          if (blob === null) {
            reject(new Error('the canvas refused to encode a PNG'));
            return;
          }
          resolve(blob);
        }, 'image/png');
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  });
}

/** The intrinsic size of an SVG document as the serializer wrote it (the `width`/`height`
 *  attributes of the root element) — the rasteriser needs the numbers without a second parse of
 *  the whole document in the browser. */
export function svgIntrinsicSize(svgText: string): { width: number; height: number } | null {
  const width = /\swidth="([0-9.]+)"/.exec(svgText);
  const height = /\sheight="([0-9.]+)"/.exec(svgText);
  if (width === null || height === null) {
    return null;
  }
  return { width: Number(width[1]), height: Number(height[1]) };
}
