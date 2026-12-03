import type {
  BootArrival,
  BootOpening,
  RememberOpeningInput,
} from '@/shared/utils/church-opening.types';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

/** Read by the boot script in index.html: keep the keys in step with it. */
export const OPENING_STORAGE_KEY = 'church-opening';
/** Hands the opening screen to the next page load, so it is up from its first paint. */
export function rememberOpening({
  church,
  message,
}: RememberOpeningInput): void {
  const opening: BootOpening = {
    message,
    name: church.name,
    initials: formatVolunteerInitials({ volunteerName: church.name }),
    logoUrl: church.logoUrl ?? null,
    accentColor: church.accentColor ?? null,
  };
  try {
    window.sessionStorage.setItem(OPENING_STORAGE_KEY, JSON.stringify(opening));
  } catch {
    // Storage off: the reload simply starts without the cover.
  }
}

/**
 * Lifts the cover the boot script painted after a switch, once the shell can
 * show the new Church. Says how this load came about, so the caller can tell
 * the User where they are: after a switch (`switched`), after a reload they
 * asked for mid-switch, which may have left them where they were
 * (`reloaded`), or neither (`null`).
 */
export function releaseBootOpening(): BootArrival {
  let handedOver = false;
  try {
    handedOver = window.sessionStorage.getItem(OPENING_STORAGE_KEY) !== null;
    window.sessionStorage.removeItem(OPENING_STORAGE_KEY);
  } catch {
    // Nothing to clear.
  }
  const cover = document.getElementById('church-opening-cover');
  if (!cover) return handedOver ? 'reloaded' : null;
  document.getElementById('app')?.removeAttribute('inert');
  cover.dataset.leaving = '';
  window.setTimeout(() => cover.remove(), 400);
  return 'switched';
}

/** Before the User reloads a stalled switch: the next load still says where they landed. */
export function rememberGiveUp(): void {
  try {
    window.sessionStorage.setItem(OPENING_STORAGE_KEY, '{}');
  } catch {
    // Storage off: the reload just says nothing.
  }
}
