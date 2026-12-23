import { vi } from 'vitest';

interface FakeImageOptions {
  /** The decoded size every picture reports. */
  width: number;
  height: number;
  /** Addresses that fail to load or decode. */
  broken?: string[];
}

/**
 * jsdom never loads images. This stands `window.Image` in for one that loads
 * every address but the broken ones a tick later, at the given size: what
 * Base UI's `AvatarImage` and the photo picker's decode wait for.
 */
export function stubImageLoading({
  width,
  height,
  broken = [],
}: FakeImageOptions) {
  class FakeImage {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = width;
    naturalHeight = height;
    referrerPolicy = '';
    crossOrigin: string | null = null;
    set src(address: string) {
      setTimeout(() =>
        broken.includes(address) ? this.onerror?.() : this.onload?.(),
      );
    }
  }
  vi.stubGlobal('Image', FakeImage);
}
