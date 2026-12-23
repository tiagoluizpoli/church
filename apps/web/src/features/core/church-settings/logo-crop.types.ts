import type { LogoShape } from '@/features/core/church-settings/logo-crop';
import type {
  CropInput,
  ImageInput,
  Rect,
  Size,
} from '@/shared/utils/image-crop.types';

/** What paints the frame behind the logo: letterbox bars and any transparent pixels. */
export type LogoFill = 'transparent' | 'white' | 'accent';

export interface LogoInitialCropInput extends ImageInput {
  shape: LogoShape;
}

export interface OutputSizeInput {
  rect: Size;
  maxSide?: number;
}

export interface LogoLayoutInput extends CropInput {
  /** "Mostrar o logo inteiro": the whole image, padded to the frame's shape. */
  letterbox: boolean;
  maxSide?: number;
}

/** How the PNG is drawn: canvas size, the image part taken, and where it lands. */
export interface LogoLayout {
  size: Size;
  source: Rect;
  target: Rect;
}

export interface FillColorInput {
  fill: LogoFill;
  /** The Church's accent as `#rrggbb`, or null when it has none. */
  accentColor: string | null;
}

export interface PixelsInput {
  /** RGBA bytes, as `ImageData.data`. */
  data: Uint8ClampedArray;
}
