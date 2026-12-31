import type {
  CentreInput,
  ClampInput,
  ContainInput,
  Crop,
  CropInput,
  InitialCropInput,
  Rect,
  StageFrameInput,
  StageLayout,
  StageLayoutInput,
} from '@/shared/utils/image-crop.types';

/** Framing a picture in the browser: the geometry the logo and the Account photo share. */
const MAX_ZOOM = 4;
/** The server's minimum longest side, for the logo and the photo: zooming never frames less. */
const MIN_CROP_WIDTH = 128;
/** The crop frame's largest share of the editor stage, leaving dimmed room around it. */
const FRAME_MAX_SHARE = 0.8;
/** Below this share a very wide image overflows the stage instead of shrinking the frame further. */
const FRAME_MIN_SHARE = 0.4;

export const clamp = ({ value, min, max }: ClampInput) =>
  Math.min(max, Math.max(min, value));

/** The source rectangle a crop takes from the image, always inside it. */
export function cropRect({ image, crop }: CropInput): Rect {
  const fitWidth = Math.min(image.width, image.height * crop.aspect);
  const width = fitWidth / crop.zoom;
  const height = width / crop.aspect;
  return {
    x: clamp({
      value: crop.centerX - width / 2,
      min: 0,
      max: image.width - width,
    }),
    y: clamp({
      value: crop.centerY - height / 2,
      min: 0,
      max: image.height - height,
    }),
    width,
    height,
  };
}

/** The deepest zoom a shape allows: 1 when the image is too small to zoom at all. */
export function maxZoom({ image, crop }: CropInput): number {
  const fitWidth = Math.min(image.width, image.height * crop.aspect);
  return clamp({ value: fitWidth / MIN_CROP_WIDTH, min: 1, max: MAX_ZOOM });
}

/** Brings the zoom into range and the centre back inside the image; the shape is the caller's. */
export function settleCrop({ image, crop }: CropInput): Crop {
  const deepest = maxZoom({ image, crop });
  const settled = {
    ...crop,
    zoom: clamp({ value: crop.zoom, min: 1, max: deepest }),
  };
  const rect = cropRect({ image, crop: settled });
  return {
    ...settled,
    centerX: rect.x + rect.width / 2,
    centerY: rect.y + rect.height / 2,
  };
}

/** The whole fit of a shape, centred, unzoomed: the start and the reset. */
export function initialCrop({ image, aspect }: InitialCropInput): Crop {
  return settleCrop({
    image,
    crop: {
      aspect,
      zoom: 1,
      centerX: image.width / 2,
      centerY: image.height / 2,
    },
  });
}

export const centre = ({ size, outer }: CentreInput): Rect => ({
  x: (outer.width - size.width) / 2,
  y: (outer.height - size.height) / 2,
  ...size,
});

/** `inner`'s shape scaled to fit inside `outer`, centred. */
export function contain({ inner, outer }: ContainInput): Rect {
  const scale = Math.min(
    outer.width / inner.width,
    outer.height / inner.height,
  );
  const size = { width: inner.width * scale, height: inner.height * scale };
  return centre({ size, outer });
}

/**
 * The frame, in stage-width units: one size while zooming (the image grows
 * behind it), sized so the whole image fits the stage at zoom 1, between 40 %
 * and 80 % of the stage so it neither swamps nor vanishes.
 */
function stageFrame({ image, crop, stage }: StageFrameInput): Rect {
  const fit = cropRect({ image, crop: { ...crop, zoom: 1 } });
  const wholeImage =
    contain({ inner: image, outer: stage }).width / image.width;
  const largest = contain({ inner: fit, outer: stage }).width / fit.width;
  const scale = clamp({
    value: wholeImage,
    min: largest * FRAME_MIN_SHARE,
    max: largest * FRAME_MAX_SHARE,
  });
  const size = { width: fit.width * scale, height: fit.height * scale };
  return centre({ size, outer: stage });
}

/**
 * The editor stage: the frame fixed in the middle, the whole image around it
 * (dimmed by the editor where the crop leaves it out). Letterboxed, the frame
 * takes the largest share and holds the whole image, centred.
 */
export function stageLayout({
  image,
  crop,
  letterbox,
  stageAspect,
}: StageLayoutInput): StageLayout {
  const stage = { width: 1, height: 1 / stageAspect };
  let frame: Rect;
  let shown: Rect;
  if (letterbox) {
    const largest = contain({
      inner: { width: crop.aspect, height: 1 },
      outer: stage,
    });
    const size = {
      width: largest.width * FRAME_MAX_SHARE,
      height: largest.height * FRAME_MAX_SHARE,
    };
    frame = centre({ size, outer: stage });
    const inside = contain({ inner: image, outer: frame });
    shown = { ...inside, x: frame.x + inside.x, y: frame.y + inside.y };
  } else {
    frame = stageFrame({ image, crop, stage });
    const rect = cropRect({ image, crop });
    const pixel = frame.width / rect.width;
    shown = {
      x: frame.x - rect.x * pixel,
      y: frame.y - rect.y * pixel,
      width: image.width * pixel,
      height: image.height * pixel,
    };
  }
  const toShares = ({ x, y, width, height }: Rect): Rect => ({
    x,
    y: y / stage.height,
    width,
    height: height / stage.height,
  });
  return { frame: toShares(frame), image: toShares(shown) };
}
