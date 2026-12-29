import { Radio } from '@base-ui/react/radio';
import { m } from '@church/i18n/messages';
import { Info } from 'lucide-react';
import * as React from 'react';
import { ChurchLogoTile } from '@/components/church-logo-tile';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RadioGroup } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { EmailHeaderPreview } from '@/features/core/church-settings/components/email-header-preview';
import type {
  CropEditorProps,
  DrawLogoInput,
  LogoCropDialogProps,
  LogoPreviewsProps,
  ProbeInput,
  SegmentedProps,
  SidebarPreviewProps,
} from '@/features/core/church-settings/components/logo-crop-dialog.types';
import {
  cropRect,
  fillColor,
  hasTransparency,
  LOGO_SHAPES,
  type LogoFill,
  type LogoShape,
  logoLayout,
  nearestShape,
  settleCrop,
} from '@/features/core/church-settings/logo-crop';
import { TOUCH_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { ImageCropStage } from '@/shared/components/image-crop-stage';
import type {
  ImageCropLabels,
  LoadedImage,
} from '@/shared/components/image-crop-stage.types';
import { useImageCrop } from '@/shared/hooks/use-image-crop';

/** The mini-previews are drawn small: they redraw on every drag move. */
const PREVIEW_MAX_SIDE = 160;
/** Transparency is probed on a thumbnail: enough to find a transparent area. */
const PROBE_MAX_SIDE = 64;
const SHAPES: LogoShape[] = ['square', 'landscape'];

/**
 * Frames a picked logo before upload: the admin picks a square or 4:3 frame,
 * drags (pointer, arrow keys) and zooms (wheel, pinch, +/−, buttons or
 * slider) with the cut-away part dimmed around the frame, or shows the whole
 * logo padded with a chosen fill; the browser draws the result to a PNG. The
 * plain `Dialog` on every width: a bottom-sheet drawer would read a vertical
 * drag as swipe-to-close.
 */
export function LogoCropDialog({
  file,
  churchName,
  accentColor,
  onConfirm,
  onCancel,
}: LogoCropDialogProps) {
  return (
    <Dialog open={file !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{m.church_settings_logo_crop_title()}</DialogTitle>
          <DialogDescription>
            {m.church_settings_logo_crop_description()}
          </DialogDescription>
        </DialogHeader>
        {file ? (
          <CropEditor
            file={file}
            churchName={churchName}
            accentColor={accentColor}
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Draws a layout to a fresh canvas: the fill, then the image. */
function drawLogo({ source, layout, color }: DrawLogoInput): HTMLCanvasElement {
  const { size, source: from, target } = layout;
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (context) {
    if (color) {
      context.fillStyle = color;
      context.fillRect(0, 0, size.width, size.height);
    }
    context.drawImage(
      source,
      from.x,
      from.y,
      from.width,
      from.height,
      target.x,
      target.y,
      target.width,
      target.height,
    );
  }
  return canvas;
}

/** Whether a decoded image has any transparent pixel, read from a thumbnail. */
function probeTransparency({ source, image }: ProbeInput): boolean {
  const scale = Math.min(
    1,
    PROBE_MAX_SIDE / Math.max(image.width, image.height),
  );
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return false;
  context.drawImage(source, 0, 0, width, height);
  return hasTransparency({
    data: context.getImageData(0, 0, width, height).data,
  });
}

function CropEditor({
  file,
  churchName,
  accentColor,
  onConfirm,
  onCancel,
}: CropEditorProps) {
  const editor = useImageCrop({ file, settle: settleCrop });
  const { imageRef, image, crop, update } = editor;
  const [letterbox, setLetterbox] = React.useState(false);
  const [fill, setFill] = React.useState<LogoFill>('white');
  const [transparent, setTransparent] = React.useState(false);
  const [preview, setPreview] = React.useState<string | null>(null);
  const shapeId = React.useId();
  const fillId = React.useId();
  const wholeId = React.useId();

  const color = fillColor({ fill, accentColor });
  const showFill = letterbox || transparent;
  const paint = showFill ? color : null;

  React.useEffect(() => {
    const source = imageRef.current;
    if (!source || !image || !crop) return;
    const layout = logoLayout({
      image,
      crop,
      letterbox,
      maxSide: PREVIEW_MAX_SIDE,
    });
    setPreview(drawLogo({ source, layout, color: paint }).toDataURL());
  }, [imageRef, image, crop, letterbox, paint]);

  const rect = image && crop ? cropRect({ image, crop }) : null;
  const shape: LogoShape =
    crop?.aspect === LOGO_SHAPES.square ? 'square' : 'landscape';

  const onImageLoad = ({ source, image: loaded }: LoadedImage) => {
    const seeThrough =
      file.type !== 'image/jpeg' &&
      probeTransparency({ source, image: loaded });
    editor.start({
      image: loaded,
      aspect: LOGO_SHAPES[nearestShape({ image: loaded })],
    });
    setTransparent(seeThrough);
    setFill(seeThrough ? 'transparent' : 'white');
  };

  const confirmCrop = () => {
    const source = imageRef.current;
    if (!source || !image || !crop) return;
    const canvas = drawLogo({
      source,
      layout: logoLayout({ image, crop, letterbox }),
      color: paint,
    });
    canvas.toBlob((blob) => {
      if (blob) onConfirm(new File([blob], 'logo.png', { type: 'image/png' }));
    }, 'image/png');
  };

  const fills: LogoFill[] = accentColor
    ? ['white', 'accent', 'transparent']
    : ['white', 'transparent'];
  const fillLabels: Record<LogoFill, string> = {
    white: m.church_settings_logo_crop_fill_white(),
    accent: m.church_settings_logo_crop_fill_accent(),
    transparent: m.church_settings_logo_crop_fill_transparent(),
  };
  const shapeLabels: Record<LogoShape, string> = {
    square: m.church_settings_logo_crop_square(),
    landscape: m.church_settings_logo_crop_landscape(),
  };
  const isTouch = useMediaQuery(TOUCH_MEDIA_QUERY);
  const cropLabels: ImageCropLabels = {
    area: m.church_settings_logo_crop_area(),
    hint: isTouch
      ? m.church_settings_logo_crop_hint_touch()
      : m.church_settings_logo_crop_hint(),
    zoom: m.church_settings_logo_crop_zoom(),
    zoomIn: m.church_settings_logo_crop_zoom_in(),
    zoomOut: m.church_settings_logo_crop_zoom_out(),
    reset: m.church_settings_logo_crop_reset(),
    zoomSmall: ({ width, height }) =>
      m.church_settings_logo_crop_zoom_small({
        width: String(width),
        height: String(height),
      }),
  };

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-[minmax(0,1fr)_18rem]">
        <ImageCropStage
          editor={editor}
          labels={cropLabels}
          onImageLoad={onImageLoad}
          testIdPrefix="logo-crop"
          letterbox={letterbox}
          paint={paint}
        />
        <div className="grid content-start gap-4">
          <div className="grid gap-1.5">
            <span id={shapeId} className="font-medium text-xs">
              {m.church_settings_logo_crop_shape()}
            </span>
            <Segmented
              labelledBy={shapeId}
              value={shape}
              disabled={!crop}
              options={SHAPES.map((value) => ({
                value,
                label: shapeLabels[value],
              }))}
              onChange={(value) => update({ aspect: LOGO_SHAPES[value] })}
            />
          </div>
          <div className="grid gap-1.5">
            <label
              htmlFor={wholeId}
              className="flex min-h-11 items-center justify-between gap-3 font-medium text-xs md:min-h-8"
            >
              {m.church_settings_logo_crop_whole()}
              <Switch
                id={wholeId}
                checked={letterbox}
                disabled={!crop}
                onCheckedChange={setLetterbox}
              />
            </label>
            {letterbox ? (
              <p
                data-testid="logo-crop-whole-notice"
                className="flex items-start gap-1.5 text-muted-foreground text-xs"
              >
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {m.church_settings_logo_crop_whole_notice()}
              </p>
            ) : null}
          </div>
          {showFill ? (
            <div className="grid gap-1.5">
              <span id={fillId} className="font-medium text-xs">
                {m.church_settings_logo_crop_fill()}
              </span>
              <Segmented
                labelledBy={fillId}
                value={fill}
                options={fills.map((value) => ({
                  value,
                  label: fillLabels[value],
                }))}
                onChange={setFill}
              />
              {transparent ? (
                <p className="text-muted-foreground text-xs">
                  {m.church_settings_logo_crop_fill_hint()}
                </p>
              ) : null}
            </div>
          ) : null}
          <LogoPreviews
            churchName={churchName}
            accentColor={accentColor}
            logoUrl={preview}
          />
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>
          {m.church_settings_logo_crop_cancel()}
        </Button>
        <Button type="button" disabled={!rect} onClick={confirmCrop}>
          {m.church_settings_logo_crop_confirm()}
        </Button>
      </DialogFooter>
    </>
  );
}

/** The house segmented choice (as the availability roster's): a radio group of equal segments. */
function Segmented<Value extends string>({
  labelledBy,
  value,
  options,
  disabled,
  onChange,
}: SegmentedProps<Value>) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        const picked = options.find((option) => option.value === next);
        if (picked) onChange(picked.value);
      }}
      className="radius-control grid auto-cols-fr grid-flow-col gap-1 bg-muted p-[3px]"
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          className="radius-control inline-flex min-h-11 items-center justify-center border border-transparent px-2 font-medium text-muted-foreground text-xs outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 data-checked:border-border data-checked:bg-background data-checked:text-foreground md:min-h-8"
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}

/** The result where it lands: the sidebar header (light and dark) and the email header, with the real components. */
function LogoPreviews({ churchName, accentColor, logoUrl }: LogoPreviewsProps) {
  return (
    <section
      data-testid="logo-crop-previews"
      aria-label={m.church_settings_logo_crop_preview()}
      className="grid gap-2"
    >
      <span className="font-medium text-xs">
        {m.church_settings_logo_crop_preview()}
      </span>
      <SidebarPreview name={churchName} logoUrl={logoUrl} dark={false} />
      <SidebarPreview name={churchName} logoUrl={logoUrl} dark />
      <figure className="grid gap-1">
        <div className="radius-control overflow-hidden border">
          <EmailHeaderPreview
            name={churchName}
            logoUrl={logoUrl}
            accentColor={accentColor}
          />
        </div>
        <figcaption className="text-muted-foreground text-xs">
          {m.church_settings_logo_crop_preview_email()}
        </figcaption>
      </figure>
    </section>
  );
}

/** The sidebar header's row (app-shell): the logo tile beside the name, on the sidebar surface. */
function SidebarPreview({ name, logoUrl, dark }: SidebarPreviewProps) {
  return (
    // Already dark, the app's own sidebar is the dark preview: the forced one hides.
    <figure className={cn('grid gap-1', dark && 'dark:hidden')}>
      <div className={cn('sidebar-preview', dark && 'dark')}>
        <div className="radius-control flex h-14 items-center gap-3 border border-sidebar-border bg-sidebar px-3 text-sidebar-foreground">
          <ChurchLogoTile name={name} logoUrl={logoUrl} size="desktop" />
          <span className="block truncate font-semibold text-sm tracking-tight">
            {name}
          </span>
        </div>
      </div>
      <figcaption className="text-muted-foreground text-xs">
        {dark
          ? m.church_settings_logo_crop_preview_sidebar_dark()
          : m.church_settings_logo_crop_preview_sidebar()}
      </figcaption>
    </figure>
  );
}
