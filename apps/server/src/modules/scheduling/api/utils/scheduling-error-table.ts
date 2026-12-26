import { m } from '@church/i18n/messages';
import type { SchedulingDomainCode } from './scheduling-error-table.types';
import type { ErrorEntry } from '@/shared/api/utils/error-table.types';

/** Scheduling's HTTP error codes: status and catalog message each. */
export const SCHEDULING_ERROR_TABLE: Record<SchedulingDomainCode, ErrorEntry> =
  {
    INVALID_REQUIRED_COUNT: {
      status: 400,
      message: m.error_invalid_required_count,
    },
    INVALID_SHIFT_SPLIT: { status: 400, message: m.error_invalid_shift_split },
    CHECK_ACCESS_DENIED: { status: 403, message: m.error_check_access_denied },
    ASSIGNMENT_ACCESS_DENIED: {
      status: 403,
      message: m.error_assignment_access_denied,
    },
    ASSIGN_ACTION_NOT_AVAILABLE: {
      status: 403,
      message: m.error_assign_action_not_available,
    },
    DRAFT_STAFFING_RECONCILIATION_REQUIRED: {
      status: 409,
      message: m.error_draft_staffing_reconciliation_required,
    },
    SCHEDULING_READ_ONLY: {
      status: 409,
      message: m.error_scheduling_read_only,
    },
    STAFFED_EVENT_TIME_BLOCK_DROP: {
      status: 409,
      message: m.error_staffed_event_time_block_drop,
    },
    SHIFT_OUT_OF_BOUNDS: { status: 409, message: m.error_shift_out_of_bounds },
    HARD_CONSTRAINT_VIOLATION: {
      status: 409,
      message: m.error_hard_constraint_violation,
    },
    BELOW_FULL_PUBLISH: { status: 409, message: m.error_below_full_publish },
    UPCOMING_ASSIGNMENTS: {
      status: 409,
      message: m.error_upcoming_assignments,
    },
    HEADCOUNT_BELOW_ASSIGNED: {
      status: 409,
      message: m.error_headcount_below_assigned,
    },
    SHIFT_REQUIREMENT_FULL: {
      status: 409,
      message: m.error_shift_requirement_full,
    },
    SCHEDULE_HAS_NO_ASSIGNMENTS: {
      status: 409,
      message: m.error_schedule_has_no_assignments,
    },
    SCHEDULE_ALREADY_PUBLISHED: {
      status: 409,
      message: m.error_schedule_already_published,
    },
    ASSIGNMENT_PROPOSAL_CHANGED: {
      status: 409,
      message: m.error_assignment_proposal_changed,
    },
    ASSIGNMENT_PROPOSAL_EXCLUSION_INVALID: {
      status: 422,
      message: m.error_assignment_proposal_exclusion_invalid,
    },
    ASSIGNMENT_PROPOSAL_STALE: {
      status: 409,
      message: m.error_assignment_proposal_stale,
    },
    NO_UNSENT_CHANGES: { status: 409, message: m.error_no_unsent_changes },
    SHIFT_STARTED: { status: 409, message: m.error_shift_started },
    MINISTRY_STOPPING: { status: 409, message: m.error_ministry_stopping },
    MINISTRY_NOT_SERVING: {
      status: 409,
      message: m.error_ministry_not_serving,
    },
    SWAP_REQUEST_UNPUBLISHED: {
      status: 409,
      message: m.error_swap_request_unpublished,
    },
    SWAP_REQUEST_SHIFT_STARTED: {
      status: 409,
      message: m.error_swap_request_shift_started,
    },
    SWAP_REQUEST_ALREADY_OPEN: {
      status: 409,
      message: m.error_swap_request_already_open,
    },
    SWAP_REQUEST_NOT_OPEN: {
      status: 409,
      message: m.error_swap_request_not_open,
    },
    // Takes `{ min }`, so schedulingErrorMessage renders it; the table entry only gives the status.
    SWAP_REQUEST_REASON_TOO_SHORT: {
      status: 400,
      message: m.error_swap_request_reason_too_short_generic,
    },
    SWAP_REQUEST_CHANGED: {
      status: 409,
      message: m.error_swap_request_changed,
    },
    // Takes `{ max }`, so schedulingErrorMessage renders it; the table entry only gives the status.
    SWAP_REQUEST_NOTE_TOO_LONG: {
      status: 400,
      message: m.error_swap_request_note_too_long_generic,
    },
    SHIFT_PUBLISHED: { status: 409, message: m.error_shift_published },
    SHIFT_HAS_RESPONSES: {
      status: 409,
      message: m.error_shift_has_responses,
    },
    ASK_BLOCKED_FLAGGED_SHIFTS: {
      status: 409,
      message: m.error_ask_blocked_flagged_shifts,
    },
    REMIND_ON_COOLDOWN: {
      status: 409,
      message: m.error_remind_on_cooldown,
    },
    // Takes `{ start, end }`, so schedulingErrorMessage renders it; the table entry only gives the status.
    EXPORT_RANGE_OUTSIDE_CYCLE: {
      status: 422,
      message: m.error_export_range_outside_cycle_generic,
    },
    EXPORT_SCHEDULE_NOT_FOUND: {
      status: 404,
      message: m.error_export_schedule_not_found,
    },
  };
