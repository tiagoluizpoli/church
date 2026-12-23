import { vi } from 'vitest';

/** An address a test hands to `broken` to see an image fail. */
export const BROKEN_IMAGE_URL = 'https://storage.test/broken.webp';

interface FakeImageOptions {
  /** The decoded size every picture reports. */
  width?: number;
  height?: number;
  /** Addresses that fail to load or decode. */
  broken?: string[];
}

/**
 * jsdom never loads images. This stands `window.Image` in for one that loads
 * every address but the broken ones a tick later (undo with
 * `vi.unstubAllGlobals()`), at the given size: what
 * Base UI's `AvatarImage` and the photo picker's decode wait for.
 */
export function stubImageLoading({
  width = 256,
  height = 256,
  broken = [],
}: FakeImageOptions = {}) {
  /** Each address that failed, once its error fired: proof it was tried. */
  const failed: string[] = [];
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = width;
    naturalHeight = height;
    referrerPolicy = '';
    crossOrigin: string | null = null;
    set src(address: string) {
      setTimeout(() => {
        if (!broken.includes(address)) {
          this.onload?.();
          return;
        }
        failed.push(address);
        this.onerror?.();
      });
    }
  }
  vi.stubGlobal('Image', FakeImage);
  return { failed };
}
