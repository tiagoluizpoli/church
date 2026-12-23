/** An image's sides as it is shown, a rotated phone photo's swapped back. */
export interface ImageSides {
  width: number;
  height: number;
}

/** What one kind of image refuses and how it is stored: the logo's, the Account photo's. */
export interface ImageRules {
  /** The refusal for these sides, or null when they pass. */
  refuseSides(sides: ImageSides): Error | null;
  maxLongestSide: number;
  /** sharp's limitInputPixels; none keeps sharp's own default. */
  maxInputPixels?: number;
  format: 'png' | 'webp';
  /** Over sharp's pixel limit. */
  tooLarge(): Error;
  /** Not PNG, JPEG or WebP by its bytes, or not readable as one. */
  unsupportedType(): Error;
}

export interface NormaliseImageInput {
  bytes: Uint8Array;
  rules: ImageRules;
}
