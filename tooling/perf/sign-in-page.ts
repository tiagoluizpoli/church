/**
 * The parts of `bun run perf:sign-in` that run inside the page. Typechecked
 * against the browser's globals (`tooling/tsconfig.browser.json`), not Bun's.
 */

export interface SignInMoments {
  lcpMs: number;
  formReadyMs: number;
}

export interface PageMoments extends SignInMoments {
  firstPaintMs: number;
  timeOrigin: number;
}

declare global {
  interface Window {
    /** Where `recordSignInMoments` leaves its moments. */
    signInMoments?: SignInMoments;
  }
}

// Playwright sends each function's source to the page on its own, so none of
// them may call another function of this module.

/** Runs in the page before any of its scripts. */
export function recordSignInMoments(): void {
  const moments: SignInMoments = { lcpMs: 0, formReadyMs: 0 };
  window.signInMoments = moments;

  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) moments.lcpMs = entry.startTime;
  }).observe({ type: 'largest-contentful-paint', buffered: true });

  // Usable: React's submit button is on screen and enabled, and the boot
  // shell's outline of the form is gone. Timed after the frame that shows it.
  const observer = new MutationObserver(() => {
    const button = document.querySelector<HTMLButtonElement>(
      '#app form button[type="submit"]',
    );
    const isShellGone = !document.getElementById('boot-shell');
    if (!button || button.disabled || !button.offsetParent || !isShellGone) {
      return;
    }
    observer.disconnect();
    requestAnimationFrame(() => {
      setTimeout(() => {
        moments.formReadyMs = performance.now();
      });
    });
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
  });
}

/** Truthy once the form is usable. */
export function readFormReadyMs(): number | undefined {
  return window.signInMoments?.formReadyMs;
}

/** Read after the form is ready; a moment never recorded reads as 0. */
export function readPageMoments(): PageMoments {
  const [paint] = performance.getEntriesByName('first-paint');
  return {
    ...(window.signInMoments ?? { lcpMs: 0, formReadyMs: 0 }),
    firstPaintMs: paint?.startTime ?? 0,
    timeOrigin: performance.timeOrigin,
  };
}
