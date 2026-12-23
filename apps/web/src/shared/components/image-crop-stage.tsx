import { Minus, Plus, RotateCcw } from 'lucide-react';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type {
  DistanceInput,
  ImageCropStageProps,
  Offset,
  Point,
} from '@/shared/components/image-crop-stage.types';
import { useControlSizes } from '@/shared/hooks/use-control-sizes';
import { cropRect, maxZoom, stageLayout } from '@/shared/utils/image-crop';
import type { Rect } from '@/shared/utils/image-crop.types';

const ZOOM_STEP = 1.2;
/** One arrow press moves the image by this share of the frame. */
const PAN_STEP = 0.05;
/** Wheel zoom: one notch (~100 px of deltaY) is about one +/− press. */
const WHEEL_ZOOM_RATE = 0.0018;
/** The editor stage's width/height. */
const STAGE_ASPECT = 4 / 3;
const PERCENT = 100;

/** A rect of shares (0–1) as absolute CSS percentages. */
function placed({ x, y, width, height }: Rect): React.CSSProperties {
  return {
    left: `${x * PERCENT}%`,
    top: `${y * PERCENT}%`,
    width: `${width * PERCENT}%`,
    height: `${height * PERCENT}%`,
  };
}

const distance = ({ a, b }: DistanceInput) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * The crop editor the logo and the Account photo share: the frame fixed on
 * the stage, the picture dragged (pointer, arrow keys) and zoomed (wheel,
 * pinch, +/−, buttons or slider) behind it, the cut-away part dimmed around
 * it. The screen around it owns the shape, the previews and the result.
 */
export function ImageCropStage({
  editor,
  labels,
  onImageLoad,
  testIdPrefix,
  letterbox = false,
  paint = null,
  round = false,
}: ImageCropStageProps) {
  const { imageRef, url, image, crop, update, reset, isReset } = editor;
  const stageRef = React.useRef<HTMLDivElement>(null);
  /** Pointers down on the stage: one drags, two pinch. */
  const pointers = React.useRef(new Map<number, Point>());
  const sizes = useControlSizes();
  const hintId = React.useId();
  const zoomId = React.useId();

  const rect = image && crop ? cropRect({ image, crop }) : null;
  const deepest = image && crop ? maxZoom({ image, crop }) : 1;
  const canZoom = !letterbox && deepest > 1;
  /** Moves the image by source pixels (the crop moves the other way). */
  const moveImage = ({ dx, dy }: Offset) => {
    if (crop && !letterbox)
      update({ centerX: crop.centerX - dx, centerY: crop.centerY - dy });
  };
  const zoomBy = (factor: number) => {
    if (crop && !letterbox) update({ zoom: crop.zoom * factor });
  };
  // The latest zoom for the native wheel listener, registered once.
  const zoomByRef = React.useRef(zoomBy);
  zoomByRef.current = zoomBy;

  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomByRef.current(Math.exp(-event.deltaY * WHEEL_ZOOM_RATE));
    };
    // Not React's onWheel: that one is passive and cannot stop the dialog scrolling.
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, []);

  const layout =
    image && crop
      ? stageLayout({ image, crop, letterbox, stageAspect: STAGE_ASPECT })
      : null;

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!rect) return;
    const step = rect.width * PAN_STEP;
    const moves: Record<string, Offset> = {
      ArrowLeft: { dx: -step, dy: 0 },
      ArrowRight: { dx: step, dy: 0 },
      ArrowUp: { dx: 0, dy: -step },
      ArrowDown: { dx: 0, dy: step },
    };
    const move = moves[event.key];
    if (move) moveImage(move);
    else if (event.key === '+' || event.key === '=') zoomBy(ZOOM_STEP);
    else if (event.key === '-' || event.key === '_') zoomBy(1 / ZOOM_STEP);
    else return;
    event.preventDefault();
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const down = pointers.current;
    const previous = down.get(event.pointerId);
    const stageWidth = event.currentTarget.clientWidth;
    if (!previous || !rect || !layout || !stageWidth) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...down].find(([id]) => id !== event.pointerId)?.[1];
    down.set(event.pointerId, next);
    if (other) {
      const before = distance({ a: previous, b: other });
      if (before > 0) zoomBy(distance({ a: next, b: other }) / before);
      return;
    }
    const scale = rect.width / (layout.frame.width * stageWidth);
    moveImage({
      dx: (next.x - previous.x) * scale,
      dy: (next.y - previous.y) * scale,
    });
  };
  const onPointerEnd = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
  };

  return (
    <div className="grid content-start gap-3">
      <div
        ref={stageRef}
        role="application"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a pan/zoom surface with its own keys (arrows, +/−), named in its label.
        tabIndex={0}
        aria-label={labels.area}
        aria-describedby={hintId}
        data-testid={`${testIdPrefix}-stage`}
        className={cn(
          'radius-surface relative w-full touch-none select-none overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
          letterbox ? 'cursor-default' : 'cursor-grab active:cursor-grabbing',
        )}
        style={{ aspectRatio: STAGE_ASPECT }}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pointers.current.set(event.pointerId, {
            x: event.clientX,
            y: event.clientY,
          });
        }}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        {layout && paint ? (
          <div
            className="absolute"
            style={{ ...placed(layout.frame), background: paint }}
          />
        ) : null}
        {url ? (
          <img
            ref={imageRef}
            src={url}
            alt=""
            draggable={false}
            data-testid={`${testIdPrefix}-image`}
            className="pointer-events-none absolute max-w-none"
            style={layout ? placed(layout.image) : { visibility: 'hidden' }}
            onLoad={(event) => {
              const source = event.currentTarget;
              onImageLoad({
                source,
                image: {
                  width: source.naturalWidth,
                  height: source.naturalHeight,
                },
              });
            }}
          />
        ) : null}
        {layout ? (
          // The cut-away part stays visible, washed toward the page by the frame's spread
          // shadow; a foreground outline on a background ring reads over any image.
          <div
            data-testid={`${testIdPrefix}-frame`}
            className={cn(
              'pointer-events-none absolute shadow-[0_0_0_9999px_var(--color-background)] shadow-background/70 outline-2 outline-foreground ring-1 ring-background',
              round && 'rounded-full',
            )}
            style={placed(layout.frame)}
          />
        ) : null}
        {layout && round ? (
          // The whole square is saved, and some places show its corners: mark its edge.
          <div
            data-testid={`${testIdPrefix}-square`}
            className="pointer-events-none absolute border border-foreground/60"
            style={placed(layout.frame)}
          />
        ) : null}
      </div>
      <p id={hintId} className="text-muted-foreground text-xs">
        {labels.hint}
      </p>
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={zoomId}>{labels.zoom}</Label>
          <Button
            type="button"
            variant="ghost"
            size={sizes.small}
            disabled={letterbox || isReset}
            onClick={reset}
          >
            <RotateCcw aria-hidden />
            {labels.reset}
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size={sizes.icon}
            disabled={!canZoom || !crop || crop.zoom <= 1}
            onClick={() => zoomBy(1 / ZOOM_STEP)}
            aria-label={labels.zoomOut}
          >
            <Minus aria-hidden />
          </Button>
          <input
            id={zoomId}
            type="range"
            min={1}
            max={deepest}
            step="any"
            disabled={!canZoom}
            value={crop?.zoom ?? 1}
            onChange={(event) => update({ zoom: Number(event.target.value) })}
            className="h-11 min-w-0 flex-1 accent-primary md:h-8"
          />
          <Button
            type="button"
            variant="outline"
            size={sizes.icon}
            disabled={!canZoom || !crop || crop.zoom >= deepest}
            onClick={() => zoomBy(ZOOM_STEP)}
            aria-label={labels.zoomIn}
          >
            <Plus aria-hidden />
          </Button>
        </div>
        {image && deepest <= 1 && !letterbox ? (
          <p className="text-muted-foreground text-xs">
            {labels.zoomSmall(image)}
          </p>
        ) : null}
      </div>
    </div>
  );
}
