import type { ReactNode } from 'react';
import type { PoolVolunteer } from '../../../hooks/use-volunteer-pool';
import type { AssignableFitTier } from '../../../utils/builder/cycle-builder-fit.utils';

interface RoleOption {
  id: string;
  name: string;
}

interface PoolAssignmentInput {
  volunteerId: string | null;
  roleId: string;
  status: string;
}

export interface VolunteerPoolSidebarProps {
  volunteers: PoolVolunteer[];
  assignments: PoolAssignmentInput[];
  roles: RoleOption[];
  selectedVolunteerId?: string;
  onSelectVolunteer?: (volunteerId: string) => void;
  /**
   * Candidates for the focused shift×role, ranked best-first. They are
   * promoted to the top of the rail rather than filtering it — an unranked
   * volunteer is still assignable, that is the override path.
   */
  focusedVolunteerIds?: string[];
  focusLabel?: string;
  /** Top of the focused shift's safe recommendations, badged as the Ideal pick. */
  idealVolunteerId?: string;
  /**
   * Everyone the leader may commit to the focused shift×role, mapped to the
   * fit tier that pick would land in — computed upstream, since the rail cannot
   * see the board's assignment state. While it and the handler below are set,
   * each listed card's "Select shift" action becomes "Pick me", and the tier is
   * what lets that button warn when the pick will demand an override reason.
   */
  assignableVolunteerFits?: Map<string, AssignableFitTier>;
  /**
   * Commits a person straight to the focused shift×role. The rail stops being a
   * hint and becomes the assignment surface.
   */
  onAssignFocusedVolunteer?: (volunteerId: string) => void;
  onClearFocus?: () => void;
  /** While covering a Swap request: the spot's heading, in place of the list's own; the rail stays in view. */
  coverHeading?: ReactNode;
}
