/**
 * Photos shrink on the device before they're sent (D189). The server keeps a photo at 1080 px ("large")
 * and 400 px ("small"; apps/api/app/modules/media/images.py), so a phone's full-size photo travelled for
 * nothing, and was often refused after a long upload: over 10 MB (a 50 MP shot, a motion photo with its
 * video inside) or over 40 megapixels. On 2026-12-04, 4 of 5 uploads from the owner's Pixel failed that
 * way (400 or 422, after 15 to 60 seconds each).
 *
 * Each photo is decoded at most LONG_EDGE on its long side, never enlarged. The loader decodes it
 * downsampled, so a 50 MP photo never sits whole in memory. It comes out upright, because Android's
 * loader (Glide) and the browser apply the EXIF orientation. It is saved as a JPEG with no metadata
 * (Android's Bitmap.compress and a canvas write none), so the location a camera writes stays on the
 * device. If any step fails, the photo goes as picked, as before, and the server still checks it.
 */
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

/** A picked photo: its address, type, name and, when the picker knows them, its size. */
export type PickedImage = {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  width?: number;
  height?: number;
};

/** 1.5 times the server's large size, so its own resampling has room. */
export const LONG_EDGE = 1600;
/** The server refuses a side under 300 px (`photo_min_side`): a very wide photo keeps at least this. */
export const MIN_SHORT_SIDE = 320;
export const JPEG_QUALITY = 0.85;

/**
 * The square box a photo is decoded into: LONG_EDGE, or more for a very wide photo so that its short
 * side stays MIN_SHORT_SIDE. A square is the same whichever way the photo turns, so the picker's size
 * (taken before the EXIF rotation on some phones) is enough.
 */
export function boundFor(width?: number, height?: number): number {
  if (!width || !height || width <= 0 || height <= 0) return LONG_EDGE;
  const long = Math.max(width, height);
  const short = Math.min(width, height);
  if ((short * LONG_EDGE) / long >= MIN_SHORT_SIDE) return LONG_EDGE;
  return Math.min(long, Math.ceil((long * MIN_SHORT_SIDE) / short));
}

/** The picked name with a .jpg ending ("PXL_1.heic" becomes "PXL_1.jpg"). */
export function jpegName(name?: string | null): string {
  const base = (name ?? "").replace(/\.[^./\\]*$/, "").trim();
  return `${base || "photo"}.jpg`;
}

export async function preparePhoto(image: PickedImage): Promise<PickedImage> {
  const bound = boundFor(image.width, image.height);
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  try {
    context = ImageManipulator.manipulate(image.uri, { maxWidth: bound, maxHeight: bound });
    const rendered = await context.renderAsync();
    try {
      const saved = await rendered.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG });
      return { uri: saved.uri, mimeType: "image/jpeg", fileName: jpegName(image.fileName), width: saved.width, height: saved.height };
    } finally {
      rendered.release();
    }
  } catch {
    return image;
  } finally {
    context?.release();
  }
}
