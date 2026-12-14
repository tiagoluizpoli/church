import { m } from '@church/i18n/messages';
import type { DomainError } from '@lunalabs/building-blocks';
import { formatCalendarDay, type Instant } from '@lunalabs/time';
import type { DomainErrorMessageInput } from './error-messages.types';
import { errorMessage } from './error-table';
import type { ErrorMessage } from './error-table.types';
import type { ArchiveBlocker } from '@/domain/archive-blockers';
import {
  AskBlockedFlaggedShiftsError,
  type FlaggedBlock,
} from '@/domain/errors/ask-blocked-flagged-shifts';
import { EventGraphRuleError } from '@/domain/errors/event-graph-rule';
import {
  EventOutsideCycleError,
  type OutsideEventReference,
} from '@/domain/errors/event-outside-cycle';
import {
  HeadcountBelowAssignedError,
  type HeadcountFloor,
} from '@/domain/errors/headcount-below-assigned';
import { InvalidCycleEventsError } from '@/domain/errors/invalid-cycle-events';
import { MinistryInUseError } from '@/domain/errors/ministry-in-use';
import {
  type ConflictingCycleReference,
  OverlappingCycleError,
} from '@/domain/errors/overlapping-cycle';
import {
  type ExistingInvitationReference,
  PendingMinistryInvitationExistsError,
} from '@/domain/errors/pending-ministry-invitation-exists';
import { RemindOnCooldownError } from '@/domain/errors/remind-on-cooldown';
import { RoleInUseError } from '@/domain/errors/role-in-use';
import { ExportRangeOutsideCycleError } from '@/domain/errors/schedule-export';
import { SectorInUseError } from '@/domain/errors/sector-in-use';
import {
  ShiftHasResponsesError,
  type ShiftResponseCount,
} from '@/domain/errors/shift-has-responses';
import { ShiftPublishedError } from '@/domain/errors/shift-published';
import {
  SwapRequestNoteTooLongError,
  SwapRequestReasonTooShortError,
} from '@/domain/errors/swap-request';
import {
  type TemplateCollisionReference,
  UnansweredTemplateCollisionsError,
} from '@/domain/errors/unanswered-template-collisions';
import { UpcomingAssignmentsError } from '@/domain/errors/upcoming-assignments';
import {
  type ValidationReason,
  ValidationRuleError,
} from '@/domain/errors/validation-rule-error';
import type { UpcomingMembershipAssignment } from '@/domain/upcoming-membership-assignments';

export const VALIDATION_REASON_MESSAGES: Record<
  ValidationReason,
  ErrorMessage
> = {
  DUPLICATE_HEADCOUNT: m.error_validation_duplicate_headcount,
  DUPLICATE_TEMPLATE_NAME: m.error_validation_duplicate_template_name,
  DUPLICATE_TEMPLATE_BLOCK_LABEL:
    m.error_validation_duplicate_template_block_label,
  USUAL_SETUP_EMPTY: m.error_validation_usual_setup_empty,
  PREPARATION_EMPTY: m.error_validation_usual_setup_empty,
  INVALID_SHIFT_INDEX: m.error_validation_invalid_shift_index,
  INVITATION_ROLE_REQUIRED: m.error_validation_invitation_role_required,
  INVALID_EVENT_BOUNDS: m.error_validation_invalid_event_bounds,
  EVENT_TIME_BLOCK_OUT_OF_BOUNDS:
    m.error_validation_event_time_block_out_of_bounds,
  EVENT_TIME_BLOCK_LABEL_REQUIRED:
    m.error_validation_event_time_block_label_required,
  DUPLICATE_EVENT_TIME_BLOCK_LABEL:
    m.error_validation_duplicate_event_time_block_label,
  DUPLICATE_EVENT_TIME_BLOCK_ID:
    m.error_validation_duplicate_event_time_block_id,
  ASK_NO_ELIGIBLE_VOLUNTEERS: m.error_validation_ask_no_eligible_volunteers,
  ASK_NO_LIVE_SHIFTS: m.error_validation_ask_no_live_shifts,
  ANSWER_BY_PAST: m.error_validation_answer_by_past,
  CANCEL_CONFIRMATION: m.error_validation_cancel_confirmation,
  PLACE_ADDRESS_NOT_FOUND: m.error_validation_place_address_not_found,
};

/** The rule-based reason a `VALIDATION_ERROR` carries, also sent to the client. */
export function validationReason(
  error: DomainError,
): ValidationReason | undefined {
  return error instanceof ValidationRuleError ? error.reason : undefined;
}

/** The request field a final Event-graph rule refused, also sent to the client. */
export function validationField(error: DomainError): string | undefined {
  return error instanceof EventGraphRuleError ? error.field : undefined;
}

/** The typed locations that block an archive, also sent to the client. */
export function archiveBlockers(
  error: DomainError,
): ArchiveBlocker[] | undefined {
  return error instanceof SectorInUseError ||
    error instanceof RoleInUseError ||
    error instanceof MinistryInUseError
    ? error.blockers
    : undefined;
}

/** The upcoming Assignments that block a Ministry Membership change, also sent to the client. */
export function upcomingAssignments(
  error: DomainError,
): UpcomingMembershipAssignment[] | undefined {
  return error instanceof UpcomingAssignmentsError
    ? error.assignments
    : undefined;
}

/** The Active Church's Cycles an overlapping range collides with, also sent to the client. */
export function conflictingCycles(
  error: DomainError,
): ConflictingCycleReference[] | undefined {
  return error instanceof OverlappingCycleError
    ? error.conflictingCycles
    : undefined;
}

/** The owned Events a Cycle range edit would exclude, also sent to the client. */
export function outsideEvents(
  error: DomainError,
): OutsideEventReference[] | undefined {
  return error instanceof EventOutsideCycleError
    ? error.outsideEvents
    : undefined;
}

/** The templates a save collides with and has no Template Precedence for, also sent to the client. */
export function templateCollisions(
  error: DomainError,
): TemplateCollisionReference[] | undefined {
  return error instanceof UnansweredTemplateCollisionsError
    ? error.collisions
    : undefined;
}

/** The Cycle's Events whose saved graph Send refuses, also sent to the client. */
export function invalidEvents(
  error: DomainError,
): OutsideEventReference[] | undefined {
  return error instanceof InvalidCycleEventsError
    ? error.invalidEvents
    : undefined;
}

/** The scope-checked original offer a duplicate refusal points at, also sent to the client. */
export function existingInvitation(
  error: DomainError,
): ExistingInvitationReference | undefined {
  return error instanceof PendingMinistryInvitationExistsError
    ? error.existingInvitation
    : undefined;
}

/** The requirements a refused headcount would leave below their assigned count, also sent to the client. */
export function headcountFloors(
  error: DomainError,
): HeadcountFloor[] | undefined {
  return error instanceof HeadcountBelowAssignedError
    ? error.headcountFloors
    : undefined;
}

/** The flagged blocks refusing an Ask, also sent to the client. */
export function flaggedBlocks(error: DomainError): FlaggedBlock[] | undefined {
  return error instanceof AskBlockedFlaggedShiftsError
    ? error.flaggedBlocks
    : undefined;
}

/** When a Schedule on cooldown can be reminded again, also sent to the client. */
export function remindAvailableAt(error: DomainError): Instant | undefined {
  return error instanceof RemindOnCooldownError
    ? error.remindAvailableAt
    : undefined;
}

/** The per-Shift answers a destructive edit would discard, also sent to the client. */
export function shiftResponses(
  error: DomainError,
): ShiftResponseCount[] | undefined {
  return error instanceof ShiftHasResponsesError
    ? error.shiftResponses
    : undefined;
}

/** The catalog text for a domain error, or undefined when its code has no entry. */
export function domainErrorMessage({
  error,
  locale,
}: DomainErrorMessageInput): string | undefined {
  const [floor] = headcountFloors(error) ?? [];
  if (floor) {
    const { assignedCount: count } = floor;
    return m.error_headcount_below_assigned_count({ count }, { locale });
  }
  if (error instanceof SwapRequestReasonTooShortError) {
    return m.error_swap_request_reason_too_short(
      { min: error.minLength },
      { locale },
    );
  }
  if (error instanceof SwapRequestNoteTooLongError) {
    return m.error_swap_request_note_too_long(
      { max: error.maxLength },
      { locale },
    );
  }
  if (error instanceof ExportRangeOutsideCycleError) {
    return m.error_export_range_outside_cycle(
      {
        start: formatCalendarDay({ day: error.startDate }),
        end: formatCalendarDay({ day: error.endDate }),
      },
      { locale },
    );
  }
  const reason = validationReason(error);
  if (error.code === 'VALIDATION_ERROR' && reason) {
    return VALIDATION_REASON_MESSAGES[reason]({}, { locale });
  }
  return errorMessage({ code: error.code, locale });
}

export function publishedShiftIds(error: DomainError): string[] | undefined {
  return error instanceof ShiftPublishedError ? error.shiftIds : undefined;
}
