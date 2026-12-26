import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';

export interface UseChooseChurchInput {
  /** Where to land once the Church is active; the switch policy may fall back to Home. */
  destination: string;
  /** The destination already belongs to the chosen Church: land on it as is. */
  destinationInChurch?: boolean;
}

export interface ChooseChurchVariables {
  church: ListActiveChurchOptions200ChurchesItem;
  /** Settles once the logo has finished growing into the opening screen. */
  morphed: Promise<void>;
}

export interface ChooseChurchInput {
  church: ListActiveChurchOptions200ChurchesItem;
  /** Holds the clicked Church's logo tile, which grows into the opening screen. */
  source?: Element | null;
}
