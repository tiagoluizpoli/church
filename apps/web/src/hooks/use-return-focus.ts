import { useRef } from 'react';

interface UseReturnFocusInput {
  open: boolean;
}

/** A popover is a `dialog` too, so this covers every surface focus can be in. */
const SURFACE = '[role="dialog"], [role="alertdialog"]';

/** Each open surface's way back, for a surface opened from inside it. */
const chains = new WeakMap<Element, HTMLElement[]>();

let release: (() => void) | undefined;

/** What has focus as a surface opens, then what to fall back on if it goes. */
function openerChain(): HTMLElement[] {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active === document.body) return [];
  const chain = [active];
  // A menu item goes with its menu: the button naming the menu is the opener.
  const menu = active.closest('[role="menu"]');
  const trigger = document.getElementById(
    menu?.getAttribute('aria-labelledby') ?? '',
  );
  if (trigger) chain.push(trigger);
  // The nearest region that takes focus: closer than the page heading.
  const region = (trigger ?? active).parentElement?.closest<HTMLElement>(
    '[tabindex]',
  );
  if (region) chain.push(region);
  const surface = active.closest<HTMLElement>(SURFACE);
  if (surface) chain.push(surface, ...(chains.get(surface) ?? []));
  return chain;
}

function canTakeFocus(element: HTMLElement) {
  return (
    element.isConnected &&
    !element.matches(':disabled') &&
    !element.closest('[inert], [data-closed]') &&
    (element.checkVisibility?.() ?? true)
  );
}

function pageHeading() {
  const heading = document.querySelector<HTMLElement>('main h1');
  if (heading && !heading.hasAttribute('tabindex')) heading.tabIndex = -1;
  return heading;
}

/**
 * Focuses the first of `chain` that can take it, else the page heading, and
 * keeps it off `<body>` until the person acts: the action behind a closed
 * surface may still be removing or disabling its opener, or enabling it again.
 */
function holdFocus(chain: HTMLElement[]) {
  release?.();
  let placed: Element | null = null;
  const place = () => {
    const active = document.activeElement;
    // Focus moved on purpose: leave it there.
    if (
      active &&
      active !== document.body &&
      active !== placed &&
      !active.closest('[data-closed]')
    )
      return release?.();
    const target = chain.find(canTakeFocus) ?? pageHeading();
    if (!target || target === active) return;
    // Another surface is open over the page: the focus is its business.
    const covered = [...document.querySelectorAll('[data-open]')].some(
      (open) => open.matches(SURFACE) && !open.contains(target),
    );
    if (covered) return release?.();
    placed = target;
    target.focus();
  };
  const observer = new MutationObserver(place);
  const stop = () => release?.();
  release = () => {
    release = undefined;
    observer.disconnect();
    document.removeEventListener('keydown', stop, true);
    document.removeEventListener('pointerdown', stop, true);
  };
  document.addEventListener('keydown', stop, true);
  document.addEventListener('pointerdown', stop, true);
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    attributeFilter: ['disabled'],
  });
  place();
}

/**
 * Returns focus to the opener of a surface that has no trigger of its own.
 * Spread the result on the popup.
 */
export function useReturnFocus({ open }: UseReturnFocusInput) {
  const chain = useRef<HTMLElement[]>([]);
  const popup = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  // Read while rendering: by the effects, the surface has already taken focus.
  if (open !== wasOpen.current) {
    wasOpen.current = open;
    if (open) chain.current = openerChain();
  }
  return {
    ref: (node: HTMLDivElement | null) => {
      popup.current = node;
      if (node) chains.set(node, chain.current);
    },
    finalFocus: () => {
      // Nothing to go on: base-ui's own choice.
      if (chain.current.length === 0) return true;
      queueMicrotask(() => {
        const node = popup.current;
        if (node?.isConnected && node.hasAttribute('data-open')) return;
        holdFocus(chain.current);
      });
      return false;
    },
  };
}
