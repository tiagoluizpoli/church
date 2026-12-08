import { useRouterState } from '@tanstack/react-router';
import { type RefObject, useEffect } from 'react';

interface UseActiveTabInViewInput {
  tabList: RefObject<HTMLElement | null>;
  dependencies?: readonly unknown[];
}

/**
 * Keeps the active routed tab on screen in a narrow, scrolling tab bar. Instant, never smooth, and only the
 * bar scrolls: scrollIntoView would also scroll the page past the intro panel on a short phone. Re-runs on
 * navigation and whenever a dependency (e.g. tabs that appear late) changes.
 */
export function useActiveTabInView({
  tabList,
  dependencies = [],
}: UseActiveTabInViewInput) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on navigation and on the caller's dependencies
  useEffect(() => {
    const bar = tabList.current;
    const active = bar?.querySelector('[data-status="active"]');
    if (!bar || !active) return;
    const tab = active.getBoundingClientRect();
    const view = bar.getBoundingClientRect();
    // Honour the bar's scroll padding, as scrollIntoView did; round out so no fraction of the tab stays clipped.
    const pad =
      Number.parseFloat(getComputedStyle(bar).scrollPaddingInlineEnd) || 0;
    if (tab.left < view.left) bar.scrollLeft -= Math.ceil(view.left - tab.left);
    else if (tab.right > view.right)
      bar.scrollLeft += Math.ceil(tab.right - view.right + pad);
  }, [pathname, tabList, ...dependencies]);
}
