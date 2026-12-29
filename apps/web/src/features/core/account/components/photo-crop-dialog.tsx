import { m } from '@church/i18n/messages';
import * as React from 'react';
import type {
  DrawSquareInput,
  PhotoCropDialogProps,
  PhotoCropEditorProps,
} from './photo-crop-dialog.types';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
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
 * square, and the result as it will show.
 */
export function PhotoCropDialog({ file, ...props }: PhotoCropDialogProps) {
  return file ? <PhotoCropEditor file={file} {...props} /> : null;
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
    <ResponsiveFormSurface
      open
      wide
      onOpenChange={(open) => (open ? undefined : onCancel())}
      title={m.account_photo_crop_title()}
      // On touch the stage's own line says it all, once.
      description={isTouch ? undefined : m.account_photo_crop_description()}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onCancel}>
            {m.account_photo_crop_cancel()}
          </Button>
          <Button type="button" disabled={!rect} onClick={confirmCrop}>
            {m.account_photo_crop_confirm()}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]">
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
      </div>
    </ResponsiveFormSurface>
  );
}
