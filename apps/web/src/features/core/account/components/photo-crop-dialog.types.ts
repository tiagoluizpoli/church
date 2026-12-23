import type { Rect } from '@/shared/utils/image-crop.types';

export interface PhotoCropDialogProps {
  /** The picture, already checked and brought down; the dialog is open while there is one. */
  file: File | null;
  /** For the menu preview's initials. */
  name: string;
  /** The square PNG to upload. */
  onConfirm: (file: File) => void;
  onCancel: () => void;
}

export type PhotoCropEditorProps = Omit<PhotoCropDialogProps, 'file'> & {
  file: File;
};

export interface DrawSquareInput {
  source: HTMLImageElement;
  rect: Rect;
  side: number;
}
