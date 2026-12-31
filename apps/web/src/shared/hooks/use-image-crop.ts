import * as React from 'react';
import type {
  ImageCrop,
  StartCropInput,
  UseImageCropInput,
} from '@/shared/hooks/use-image-crop.types';
import { initialCrop, settleCrop } from '@/shared/utils/image-crop';
import type { Crop, Size } from '@/shared/utils/image-crop.types';

/** The crop state the logo and the Account photo editors share; `ImageCropStage` shows it. */
export function useImageCrop({
  file,
  settle = settleCrop,
}: UseImageCropInput): ImageCrop {
  const imageRef = React.useRef<HTMLImageElement>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [image, setImage] = React.useState<Size | null>(null);
  const [crop, setCrop] = React.useState<Crop | null>(null);

  React.useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const start = ({ image: loaded, aspect }: StartCropInput) => {
    setImage(loaded);
    setCrop(
      settle({ image: loaded, crop: initialCrop({ image: loaded, aspect }) }),
    );
  };
  const update = (changes: Partial<Crop>) => {
    if (image && crop)
      setCrop(settle({ image, crop: { ...crop, ...changes } }));
  };
  const initial =
    image && crop ? initialCrop({ image, aspect: crop.aspect }) : null;
  const reset = () => {
    if (image && initial) setCrop(settle({ image, crop: initial }));
  };
  const isReset =
    !crop ||
    (crop.zoom === initial?.zoom &&
      crop.centerX === initial.centerX &&
      crop.centerY === initial.centerY);

  return { imageRef, url, image, crop, start, update, reset, isReset };
}
