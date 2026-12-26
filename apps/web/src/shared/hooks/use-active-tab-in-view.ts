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
    // Honour the bar's scroll padding, as scrollIntoView did (it also clears an edge fade); round out so no
    // fraction of the tab stays clipped. The browser clamps the scroll at either end.
    const style = getComputedStyle(bar);
    const start = Number.parseFloat(style.scrollPaddingInlineStart) || 0;
    const end = Number.parseFloat(style.scrollPaddingInlineEnd) || 0;
    const before = view.left + start - tab.left;
    const after = tab.right - (view.right - end);
    if (before > 0) bar.scrollLeft -= Math.ceil(before);
    else if (after > 0) bar.scrollLeft += Math.ceil(after);
  }, [pathname, tabList, ...dependencies]);
}
