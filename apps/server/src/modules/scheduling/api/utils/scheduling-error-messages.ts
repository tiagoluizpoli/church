import { m } from '@church/i18n/messages';
import type { DomainError } from '@lunalabs/building-blocks';
import { formatCalendarDay, type Instant } from '@lunalabs/time';
import type { DomainErrorMessageInput } from '@/modules/core/api/utils/error-messages.types';
import {
  AskBlockedFlaggedShiftsError,
  type FlaggedBlock,
} from '@/modules/scheduling/domain/errors/ask-blocked-flagged-shifts';
import {
  HeadcountBelowAssignedError,
  type HeadcountFloor,
} from '@/modules/scheduling/domain/errors/headcount-below-assigned';
import { RemindOnCooldownError } from '@/modules/scheduling/domain/errors/remind-on-cooldown';
import { ExportRangeOutsideCycleError } from '@/modules/scheduling/domain/errors/schedule-export';
import {
  ShiftHasResponsesError,
  type ShiftResponseCount,
} from '@/modules/scheduling/domain/errors/shift-has-responses';
import { ShiftPublishedError } from '@/modules/scheduling/domain/errors/shift-published';
import {
  SwapRequestNoteTooLongError,
  SwapRequestReasonTooShortError,
} from '@/modules/scheduling/domain/errors/swap-request';
import { UpcomingAssignmentsError } from '@/modules/scheduling/domain/errors/upcoming-assignments';
import type { UpcomingMembershipAssignment } from '@/modules/scheduling/domain/upcoming-membership-assignments';
import type { ErrorMessage } from '@/shared/api/utils/error-table.types';
import type { ValidationReason } from '@/shared/domain/errors/validation-rule-error';

/** Scheduling's validation reasons; Core words the rest, and together they cover the list. */
export const SCHEDULING_REASON_MESSAGES = {
  DUPLICATE_HEADCOUNT: m.error_validation_duplicate_headcount,
  USUAL_SETUP_EMPTY: m.error_validation_usual_setup_empty,
  PREPARATION_EMPTY: m.error_validation_usual_setup_empty,
  INVALID_SHIFT_INDEX: m.error_validation_invalid_shift_index,
  ASK_NO_ELIGIBLE_VOLUNTEERS: m.error_validation_ask_no_eligible_volunteers,
  ASK_NO_LIVE_SHIFTS: m.error_validation_ask_no_live_shifts,
  ANSWER_BY_PAST: m.error_validation_answer_by_past,
} satisfies Partial<Record<ValidationReason, ErrorMessage>>;

/** The upcoming Assignments that block a Ministry Membership change, also sent to the client. */
export function upcomingAssignments(
  error: DomainError,
): UpcomingMembershipAssignment[] | undefined {
  return error instanceof UpcomingAssignmentsError
    ? error.assignments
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

export function publishedShiftIds(error: DomainError): string[] | undefined {
  return error instanceof ShiftPublishedError ? error.shiftIds : undefined;
}

/** The text for a Scheduling error whose message takes values, or undefined for every other error. */
export function schedulingErrorMessage({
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
  return undefined;
}
