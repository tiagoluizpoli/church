import type { ReactNode } from 'react';
import type { VolunteerPoolItem } from '../../../hooks/use-volunteer-pool';
import type { AssignableFitTier } from '../../../utils/builder/cycle-builder-fit.utils';
import type { GroupMode } from '../../../utils/builder/volunteer-pool-groups';
import type { PoolRow } from '../../../utils/builder/volunteer-pool-rows';

export interface VolunteerPoolListProps {
  groupMode: GroupMode;
  /**
   * People ranked for the focused shift×role, best first, or null when nothing
   * is focused. They are promoted above the rest of the pool rather than
   * replacing it — an unranked volunteer is still assignable as an override.
   */
  focusedVolunteers: VolunteerPoolItem[] | null;
  otherVolunteers: VolunteerPoolItem[];
  selectedVolunteerId?: string;
  idealVolunteerId?: string;
  onSelectVolunteer?: (volunteerId: string) => void;
  /**
   * When focus assignment is live: who may be committed and at what tier, plus
   * the handler that commits a card straight to the focused shift×role.
   */
  assignableVolunteerFits?: Map<string, AssignableFitTier> | null;
  onAssignVolunteer?: (volunteerId: string) => void;
  /** The rail's scroll viewport — the element the windowing measures against. */
  scrollElement: HTMLDivElement | null;
}

export interface VirtualPoolRowsProps {
  rows: PoolRow[];
  renderRow: (row: PoolRow) => ReactNode;
  scrollElement: HTMLDivElement | null;
}

export interface GroupHeaderProps {
  label: string;
  count: number;
  icon?: 'role' | 'focus';
  open?: boolean;
  onToggle?: () => void;
}
