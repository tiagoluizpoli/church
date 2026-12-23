import { vi } from 'vitest';

/** An image address holding this word fails to load under `stubImages`. */
export const BROKEN_IMAGE = 'broken';

/**
 * jsdom never loads an image, so an Avatar would keep its initials whatever the
 * address. Every address then loads, except one holding `BROKEN_IMAGE`. Undo
 * with `vi.unstubAllGlobals()`.
 */
export function stubImages() {
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;

      set src(address: string) {
        queueMicrotask(() => {
          if (address.includes(BROKEN_IMAGE)) this.onerror?.();
          else this.onload?.();
        });
      }
    },
  );
}
