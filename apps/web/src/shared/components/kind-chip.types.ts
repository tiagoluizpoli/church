import type { LucideIcon } from 'lucide-react';
import type { GetNotifications200ItemsItem } from '@/infrastructure/api/churchAPI.schemas';

export type NotificationCategory = GetNotifications200ItemsItem['category'];

export type ChipTone =
  | 'time'
  | 'serve'
  | 'agenda'
  | 'notice'
  | 'answer'
  | 'church';

export interface ChipLook {
  Icon: LucideIcon;
  tone: ChipTone;
}

export interface KindChipProps {
  /** None (a kind this build does not know) gets the bell on the notice tone. */
  category?: NotificationCategory;
  /** Replaces the category's icon, keeping its tone. */
  icon?: LucideIcon;
  /** The unread dot on the chip's corner. */
  unread?: boolean;
  className?: string;
}
