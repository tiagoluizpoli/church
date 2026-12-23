export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

/** Shape (width/height), zoom (1 = the largest crop that fits) and centre in image pixels. */
export interface Crop {
  aspect: number;
  zoom: number;
  centerX: number;
  centerY: number;
}

export interface ImageInput {
  image: Size;
}

export interface CropInput extends ImageInput {
  crop: Crop;
}

export interface ClampInput {
  value: number;
  min: number;
  max: number;
}

export interface InitialCropInput extends ImageInput {
  aspect: number;
}

export interface CentreInput {
  size: Size;
  outer: Size;
}

export interface ContainInput {
  inner: Size;
  outer: Size;
}

/** Frame and image as shares (0–1) of the editor stage's width and height. */
export interface StageLayout {
  frame: Rect;
  image: Rect;
}

export interface StageLayoutInput extends CropInput {
  letterbox: boolean;
  /** The stage's width/height. */
  stageAspect: number;
}

export interface StageFrameInput extends CropInput {
  stage: Size;
}
