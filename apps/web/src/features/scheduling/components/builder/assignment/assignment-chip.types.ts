import type { ComponentPropsWithRef } from 'react';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

export type ConflictStatus = 'double_booked' | 'unavailable';
/**
 * Where this row stands with the *server*: without it a write still in
 * flight, one that saved a moment ago and one that saved last week are the
 * same pixels.
 */
export type AssignmentSyncState = 'pending' | 'saved' | 'failed';
/**
 * A chip that opens a picker is that picker's trigger: the popup's ref, id and
 * aria state reach its button through these props.
 */
export interface AssignmentChipProps
  extends Omit<ComponentPropsWithRef<'button'>, 'children' | 'className'> {
  /** Null for a place whose Person deleted their account: it still counts. */
  volunteerName: string | null;
  volunteerMembership?: AssigneeMembership;
  conflictStatus?: ConflictStatus;
  syncState?: AssignmentSyncState;
  readOnly?: boolean;
}
