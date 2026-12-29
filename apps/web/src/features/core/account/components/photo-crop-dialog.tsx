import { m } from '@church/i18n/messages';
import * as React from 'react';
import type {
  DrawSquareInput,
  PhotoCropDialogProps,
  PhotoCropEditorProps,
} from './photo-crop-dialog.types';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { TOUCH_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { ImageCropStage } from '@/shared/components/image-crop-stage';
import type {
  ImageCropLabels,
  LoadedImage,
} from '@/shared/components/image-crop-stage.types';
import { useImageCrop } from '@/shared/hooks/use-image-crop';
import { cropRect } from '@/shared/utils/image-crop';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

/** The photo is always square. */
const SQUARE = 1;
/** The server keeps at most 256 px; sending more only costs bandwidth. */
const OUTPUT_MAX_SIDE = 256;
/** The previews redraw on every drag move, so they are drawn small. */
const PREVIEW_SIDE = 128;

/** Draws a square part of the picture to a fresh canvas of `side` px. */
function drawSquare({ source, rect, side }: DrawSquareInput) {
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  canvas
    .getContext('2d')
    ?.drawImage(
      source,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      0,
      0,
      side,
      side,
    );
  return canvas;
}

/**
 * Frames a picked photo before upload: the logo's crop editor with a fixed
 * square, and the result as it will show. The plain
 * `Dialog` on every width: a bottom-sheet drawer would read a vertical drag
 * as swipe-to-close.
 */
export function PhotoCropDialog({
  file,
  name,
  onConfirm,
  onCancel,
}: PhotoCropDialogProps) {
  const isTouch = useMediaQuery(TOUCH_MEDIA_QUERY);
  return (
    <Dialog open={file !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{m.account_photo_crop_title()}</DialogTitle>
          {/* On touch the stage's own line says it all, once. */}
          {isTouch ? null : (
            <DialogDescription>
              {m.account_photo_crop_description()}
            </DialogDescription>
          )}
        </DialogHeader>
        {file ? (
          <PhotoCropEditor
            file={file}
            name={name}
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PhotoCropEditor({
  file,
  name,
  onConfirm,
  onCancel,
}: PhotoCropEditorProps) {
  const editor = useImageCrop({ file });
  const isTouch = useMediaQuery(TOUCH_MEDIA_QUERY);
  const { imageRef, image, crop } = editor;
  const [preview, setPreview] = React.useState<string | null>(null);
  const rect = image && crop ? cropRect({ image, crop }) : null;

  React.useEffect(() => {
    const source = imageRef.current;
    if (!source || !image || !crop) return;
    const shown = cropRect({ image, crop });
    setPreview(
      drawSquare({ source, rect: shown, side: PREVIEW_SIDE }).toDataURL(),
    );
  }, [imageRef, image, crop]);

  const confirmCrop = () => {
    const source = imageRef.current;
    if (!source || !rect) return;
    const side = Math.min(OUTPUT_MAX_SIDE, Math.round(rect.width));
    drawSquare({ source, rect, side }).toBlob((blob) => {
      if (blob) onConfirm(new File([blob], 'photo.png', { type: 'image/png' }));
    }, 'image/png');
  };

  const labels: ImageCropLabels = {
    area: m.account_photo_crop_area(),
    hint: isTouch
      ? m.account_photo_crop_hint_touch()
      : m.account_photo_crop_hint(),
    zoom: m.account_photo_crop_zoom(),
    zoomIn: m.account_photo_crop_zoom_in(),
    zoomOut: m.account_photo_crop_zoom_out(),
    reset: m.account_photo_crop_reset(),
    zoomSmall: ({ width, height }) =>
      m.account_photo_crop_zoom_small({
        width: String(width),
        height: String(height),
      }),
  };
  const initials = formatVolunteerInitials({ volunteerName: name });

  return (
    <>
      <DialogBody className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1fr)_18rem]">
        <ImageCropStage
          editor={editor}
          labels={labels}
          onImageLoad={({ image: loaded }: LoadedImage) =>
            editor.start({ image: loaded, aspect: SQUARE })
          }
          testIdPrefix="photo-crop"
        />
        <section
          data-testid="photo-crop-previews"
          aria-label={m.account_photo_crop_preview()}
          className="grid content-start gap-3"
        >
          <span className="font-medium text-xs">
            {m.account_photo_crop_preview()}
          </span>
          <Avatar className="size-20">
            {preview ? <AvatarImage src={preview} alt="" /> : null}
            <AvatarFallback className="bg-primary/12 font-medium text-2xl text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>
          <figure className="grid gap-1">
            <div className="radius-control flex items-center gap-2 border bg-card p-2">
              <Avatar className="size-9">
                {preview ? <AvatarImage src={preview} alt="" /> : null}
                <AvatarFallback className="bg-primary/12 font-medium text-primary">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <span className="truncate font-medium text-sm">{name}</span>
            </div>
            <figcaption className="text-muted-foreground text-xs">
              {m.account_photo_crop_preview_menu()}
            </figcaption>
          </figure>
        </section>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {m.account_photo_crop_cancel()}
        </Button>
        <Button type="button" disabled={!rect} onClick={confirmCrop}>
          {m.account_photo_crop_confirm()}
        </Button>
      </DialogFooter>
    </>
  );
}
