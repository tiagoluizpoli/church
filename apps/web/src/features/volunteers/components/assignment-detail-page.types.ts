import type { CachedAssignmentDetail } from '../lib/my-schedule-schemas.types';

export interface AssignmentDetailPageProps {
  assignmentId: string;
}

export type RosterGroup = CachedAssignmentDetail['roster'][number];
export type ShiftTiming = 'upcoming' | 'running' | 'past';

export interface WhenInput {
  detail: CachedAssignmentDetail;
  timeZone: string;
}

export interface IntroLineInput {
  detail: CachedAssignmentDetail;
  past: boolean;
}

export interface WhenValueProps {
  when: string;
  timing: ShiftTiming;
  countdown: string | null;
}

export interface SwapActionProps {
  disabled: boolean;
  onAsk: () => void;
}

export interface SwapStatusProps {
  detail: CachedAssignmentDetail;
}

export interface RosterRowProps {
  group: RosterGroup;
}

export interface RosterProps {
  detail: CachedAssignmentDetail;
  past: boolean;
}

export interface AssignmentViewProps {
  detail: CachedAssignmentDetail;
  isOnline: boolean;
  isCached: boolean;
  isRefreshing: boolean;
  isRefreshError: boolean;
  onRefresh: () => void;
}
