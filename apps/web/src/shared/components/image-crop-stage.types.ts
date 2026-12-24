import type { ImageCrop } from '@/shared/hooks/use-image-crop.types';
import type { Size } from '@/shared/utils/image-crop.types';

/** The editor's words, from the screen that uses it. */
export interface ImageCropLabels {
  /** The stage's accessible name: what it is and its keys. */
  area: string;
  hint: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  reset: string;
  /** Why a picture this small cannot zoom. */
  zoomSmall: (image: Size) => string;
}

export interface LoadedImage {
  source: HTMLImageElement;
  image: Size;
}

export interface ImageCropStageProps {
  editor: ImageCrop;
  labels: ImageCropLabels;
  /** Once the picture decodes: the caller starts the crop with its shape. */
  onImageLoad: (loaded: LoadedImage) => void;
  /** Prefixes the stage's, image's and frame's test ids. */
  testIdPrefix: string;
  /** The whole picture, padded to the frame: no pan or zoom. */
  letterbox?: boolean;
  /** Painted inside the frame, under the picture, or null for none. */
  paint?: string | null;
  /** A round frame: the cut-away part is dimmed outside a circle. */
  round?: boolean;
}

export interface Offset {
  dx: number;
  dy: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface DistanceInput {
  a: Point;
  b: Point;
}
