import { onTestFinished, vi } from 'vitest';

/** Answers the app's `min-width` queries as a viewport this many pixels wide. */
export function atViewportWidth(width: number): void {
  const spy = vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: width >= Number(/min-width:\s*(\d+)rem/.exec(query)?.[1]) * 16,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
  onTestFinished(() => spy.mockRestore());
}
