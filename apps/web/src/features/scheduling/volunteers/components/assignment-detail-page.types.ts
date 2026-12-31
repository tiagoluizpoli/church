import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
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
  /** `Chegada 08:30`, or null when the Shift has no arrival. */
  arrival: string | null;
  timing: ShiftTiming;
  countdown: string | null;
}

export interface SwapActionProps {
  disabled: boolean;
  onAsk: () => void;
  /** After a kept request: "you can ask again" instead of the first-time prompt. */
  askAgain: boolean;
}

export interface SwapStatusProps {
  detail: CachedAssignmentDetail;
  timeZone: string;
}

export interface SwapProgressProps {
  /** The outcome step once there is one; null while the leader decides. */
  outcome: 'kept' | 'covered' | null;
  /** The leader looking into it, only when they share it; open requests only. */
  lookingLeaderName?: string | null;
}

export interface ReplacingStatusProps {
  detail: CachedAssignmentDetail;
}

export interface SwapBannerProps {
  /** The heading's id; two banners can show at once. */
  headingId?: string;
  tone: string;
  title: string;
  icon: LucideIcon;
  children?: ReactNode;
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
