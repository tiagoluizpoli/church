import type { MouseEvent } from 'react';

/** Home's coverage row title morphs into the schedule page header under this name. */
export const SCHEDULE_TITLE_TRANSITION = 'schedule-title';

/** Home's shift title morphs into the shift page header under this name. */
export const SHIFT_TITLE_TRANSITION = 'shift-title';

/** The shift card or row Home's shift link starts from grows into the shift page's header panel. */
export const SHIFT_PANEL_TRANSITION = 'shift-panel';

interface NameMorphSourceInput {
  event: MouseEvent<HTMLAnchorElement>;
  name: string;
  /** The element to name when the title is not inside the clicked link. */
  title?: HTMLElement | null;
}

/**
 * Names only the clicked link's `[data-morph-title]` for the header morph, so
 * the page never holds two elements with the same view-transition name.
 */
export function nameMorphSource({
  event,
  name,
  title: target,
}: NameMorphSourceInput) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey)
    return;
  for (const title of document.querySelectorAll<HTMLElement>(
    '[data-morph-title]',
  ))
    title.style.viewTransitionName = '';
  const title =
    target ??
    event.currentTarget.querySelector<HTMLElement>('[data-morph-title]');
  if (title) title.style.viewTransitionName = name;
}
