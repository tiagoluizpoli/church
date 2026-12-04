import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface RememberOpeningInput {
  church: ListActiveChurchOptions200ChurchesItem;
  /** The opening line, already translated: the boot script has no catalogue. */
  message: string;
}

export interface BootOpening {
  message: string;
  name: string;
  /** Shown in place of a missing logo, as ChurchLogoTile does. */
  initials: string;
  logoUrl: string | null;
  accentColor: string | null;
}

/** How a page load came about after a switch: see `releaseBootOpening`. */
export type BootArrival = 'switched' | 'reloaded' | null;
