import type {
  HeldPermission,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';

/** A permission whose holding anywhere opens a section of Home. */
export type HomeSectionPermission = HeldPermission | OwnPermission;

export interface HomeCapacities {
  /** Church section: `core:church-settings.view` held anywhere. */
  church: boolean;
  /** The Cycles in the Cycle band: `core:calendar.view` held anywhere. */
  cycles: boolean;
  /** Schedules I lead: `scheduling:schedules.view` held anywhere. */
  leadership: boolean;
  /** My serving: `core:own-dashboard.view`, while Scheduling is on. */
  serving: boolean;
  /** Schedules of the whole Church: `scheduling:schedules.view` with no Ministry. */
  churchWide: boolean;
  /** Identity of the caller's rules; changes whenever what they may do changes. */
  leadershipScope: string;
}

export type HomeCapacityState =
  | { status: 'resolving' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; capacities: HomeCapacities };
