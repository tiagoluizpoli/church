import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

export type ConflictStatus = 'double_booked' | 'unavailable';
/**
 * Where this row stands with the *server*: without it a write still in
 * flight, one that saved a moment ago and one that saved last week are the
 * same pixels.
 */
export type AssignmentSyncState = 'pending' | 'saved' | 'failed';
export interface AssignmentChipProps {
  volunteerName: string;
  volunteerMembership?: AssigneeMembership;
  conflictStatus?: ConflictStatus;
  syncState?: AssignmentSyncState;
  onClick?: () => void;
  readOnly?: boolean;
}
