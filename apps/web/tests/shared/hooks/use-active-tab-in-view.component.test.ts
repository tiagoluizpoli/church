import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useActiveTabInView } from '@/shared/hooks/use-active-tab-in-view';

vi.mock('@tanstack/react-router', () => ({
  useRouterState: () => '/app/ministries/1/settings',
}));

/** jsdom has no layout: a 300px bar with a 40px fade on the end and a 24px one on the start. */
function barWithActiveTab({ left, right }: { left: number; right: number }) {
  const bar = document.createElement('ul');
  // jsdom computes no scroll padding.
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    scrollPaddingInlineStart: '24px',
    scrollPaddingInlineEnd: '40px',
  } as CSSStyleDeclaration);
  bar.innerHTML = '<li><a data-status="active"></a></li>';
  bar.getBoundingClientRect = () => ({ left: 0, right: 300 }) as DOMRect;
  const tab = bar.querySelector('a') as HTMLAnchorElement;
  tab.getBoundingClientRect = () => ({ left, right }) as DOMRect;
  bar.scrollLeft = 100;
  return bar;
}

describe('useActiveTabInView', () => {
  it.each([
    { where: 'past the end', left: 280, right: 380, scrollLeft: 220 },
    { where: 'under the end fade', left: 180, right: 280, scrollLeft: 120 },
    { where: 'under the start fade', left: 10, right: 110, scrollLeft: 86 },
    { where: 'in clear view', left: 50, right: 150, scrollLeft: 100 },
  ])('scrolls the bar for a tab $where', ({ left, right, scrollLeft }) => {
    const bar = barWithActiveTab({ left, right });

    renderHook(() => useActiveTabInView({ tabList: { current: bar } }));

    expect(bar.scrollLeft).toBe(scrollLeft);
  });
});
