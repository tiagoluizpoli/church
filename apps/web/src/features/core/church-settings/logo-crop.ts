import type {
  FillColorInput,
  LogoInitialCropInput,
  LogoLayout,
  LogoLayoutInput,
  OutputSizeInput,
  PixelsInput,
} from '@/features/core/church-settings/logo-crop.types';
import {
  clamp,
  contain,
  cropRect,
  initialCrop as initialImageCrop,
  settleCrop as settleImageCrop,
} from '@/shared/utils/image-crop';
import type {
  Crop,
  CropInput,
  ImageInput,
  Size,
} from '@/shared/utils/image-crop.types';

export type {
  LogoFill,
  LogoLayout,
} from '@/features/core/church-settings/logo-crop.types';
export {
  cropRect,
  maxZoom,
  stageLayout,
} from '@/shared/utils/image-crop';
export type {
  Crop,
  Rect,
  Size,
  StageLayout,
} from '@/shared/utils/image-crop.types';

/** Framing a logo in the browser: square to 4:3 landscape, the server's rule (owner, 2026-11-22). */
export const MIN_ASPECT = 1;
export const MAX_ASPECT = 4 / 3;
/** The two frames the admin picks from (owner, 2026-11-24). */
export const LOGO_SHAPES = { square: MIN_ASPECT, landscape: MAX_ASPECT };
export type LogoShape = keyof typeof LOGO_SHAPES;
/** Shapes nearer square than this (the geometric midpoint) start square. */
const SHAPE_MIDPOINT = Math.sqrt(MIN_ASPECT * MAX_ASPECT);
/** The server stores at most 512 px; sending more only costs bandwidth. */
export const OUTPUT_MAX_SIDE = 512;
const WHITE = '#ffffff';
/** RGBA: every fourth byte, from index 3, is alpha. */
const RGBA_CHANNELS = 4;
const ALPHA_INDEX = 3;
const OPAQUE = 255;

/** Brings shape and zoom into range and the centre back inside the image. */
export function settleCrop({ image, crop }: CropInput): Crop {
  const aspect = clamp({
    value: crop.aspect,
    min: MIN_ASPECT,
    max: MAX_ASPECT,
  });
  return settleImageCrop({ image, crop: { ...crop, aspect } });
}

/** The frame nearest the image's own shape. */
export function nearestShape({ image }: ImageInput): LogoShape {
  return image.width / image.height >= SHAPE_MIDPOINT ? 'landscape' : 'square';
}

/** The whole fit of a shape, centred, unzoomed: the start and the reset. */
export function initialCrop({ image, shape }: LogoInitialCropInput): Crop {
  return initialImageCrop({ image, aspect: LOGO_SHAPES[shape] });
}

/** Whole pixels, longest side ≤ `maxSide` (512), still within 1:1–4:3 after rounding. */
export function outputSize({
  rect,
  maxSide = OUTPUT_MAX_SIDE,
}: OutputSizeInput): Size {
  const scale = Math.min(1, maxSide / rect.width);
  const width = Math.round(rect.width * scale);
  const height = Math.min(width, Math.round(rect.height * scale));
  return { width: Math.min(width, Math.floor((4 * height) / 3)), height };
}

/**
 * Cover (the default) draws the crop over the whole canvas. Letterbox draws
 * the whole image contained in a frame of the crop's shape, centred, so the
 * bars (painted with the fill) sit on the two sides the image does not reach.
 */
export function logoLayout({
  image,
  crop,
  letterbox,
  maxSide,
}: LogoLayoutInput): LogoLayout {
  if (!letterbox) {
    const source = cropRect({ image, crop });
    const size = outputSize({ rect: source, maxSide });
    return { size, source, target: { x: 0, y: 0, ...size } };
  }
  const frame =
    image.width / image.height > crop.aspect
      ? { width: image.width, height: image.width / crop.aspect }
      : { width: image.height * crop.aspect, height: image.height };
  const size = outputSize({ rect: frame, maxSide });
  return {
    size,
    source: { x: 0, y: 0, ...image },
    target: contain({ inner: image, outer: size }),
  };
}

/** The colour painted under the logo, or null to keep it transparent. */
export function fillColor({
  fill,
  accentColor,
}: FillColorInput): string | null {
  if (fill === 'white') return WHITE;
  if (fill === 'accent') return accentColor;
  return null;
}

/** Whether any pixel is less than fully opaque. */
export function hasTransparency({ data }: PixelsInput): boolean {
  for (let index = ALPHA_INDEX; index < data.length; index += RGBA_CHANNELS)
    if ((data[index] ?? OPAQUE) < OPAQUE) return true;
  return false;
}
