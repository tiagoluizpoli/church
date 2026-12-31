import type * as React from 'react';
import type { Crop, CropInput, Size } from '@/shared/utils/image-crop.types';

export interface UseImageCropInput {
  /** The picked picture; a new one starts the crop over. */
  file: File;
  /** Keeps a crop within the caller's rules; by default only zoom and centre are settled. */
  settle?: (input: CropInput) => Crop;
}

export interface StartCropInput {
  image: Size;
  aspect: number;
}

/** One picture being cropped: its address, decoded size and crop. */
export interface ImageCrop {
  imageRef: React.RefObject<HTMLImageElement | null>;
  /** The picture's object address, revoked when the file changes. */
  url: string | null;
  /** Null until the picture decodes. */
  image: Size | null;
  crop: Crop | null;
  /** Once the picture decodes: its size and the shape to start with. */
  start: (input: StartCropInput) => void;
  update: (changes: Partial<Crop>) => void;
  /** Back to the whole fit of the current shape. */
  reset: () => void;
  /** Already at the whole fit: nothing to reset. */
  isReset: boolean;
}
