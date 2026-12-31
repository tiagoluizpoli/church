import { m } from '@church/i18n/messages';
import type { CoreErrorCode, ErrorEntry } from './error-table.types';

/** Core's HTTP error codes: status and catalog message each. Scheduling's are in its own table. */
export const CORE_ERROR_TABLE: Record<CoreErrorCode, ErrorEntry> = {
  UNAUTHORIZED: { status: 401, message: m.error_unauthorized },
  FORBIDDEN: { status: 403, message: m.error_forbidden },
  MODULE_OFF: { status: 403, message: m.error_module_off },
  MODULE_LOCKED: { status: 403, message: m.error_module_locked },
  MODULE_NOT_SWITCHABLE: {
    status: 422,
    message: m.error_module_not_switchable,
  },
  MODULE_TURN_OFF_NOT_PENDING: {
    status: 409,
    message: m.error_module_turn_off_not_pending,
  },
  // Without a word about money: the controller words it for one who may see
  // the Church's billing.
  MODULE_TURN_OFF_AUTOMATIC: {
    status: 409,
    message: m.error_module_turn_off_automatic,
  },
  TERMS_NOT_ACCEPTED: {
    status: 409,
    message: m.error_terms_not_accepted,
  },
  MODULE_PRICE_MISSING: {
    status: 409,
    message: m.error_module_price_missing,
  },
  BILL_PRICE_MISSING: {
    status: 409,
    message: m.error_bill_price_missing,
  },
  BILL_NOT_PAYABLE: {
    status: 409,
    message: m.error_bill_not_payable,
  },
  BILL_RECEIPT_NOT_AVAILABLE: {
    status: 409,
    message: m.error_bill_receipt_not_available,
  },
  SERVICE_INVOICE_NOT_AVAILABLE: {
    status: 409,
    message: m.error_service_invoice_not_available,
  },
  // A turn-on refused while a Bill is overdue: BILL_OVERDUE only to who may see
  // billing; MODULE_TURN_ON_BLOCKED, without a word about money, to the others.
  BILL_OVERDUE: { status: 409, message: m.error_bill_overdue },
  MODULE_TURN_ON_BLOCKED: {
    status: 409,
    message: m.error_module_turn_on_blocked,
  },
  PIX_AUTOMATIC_OFF: {
    status: 409,
    message: m.error_pix_automatic_off,
  },
  PIX_AUTOMATIC_ACTIVE: {
    status: 409,
    message: m.error_pix_automatic_active,
  },
  DOCUMENT_INVALID: { status: 422, message: m.error_document_invalid },
  NOT_FOUND: { status: 404, message: m.error_not_found },
  ACTIVE_CHURCH_SELECTION_REQUIRED: {
    status: 409,
    message: m.error_active_church_selection_required,
  },
  RATE_LIMITED: { status: 429, message: m.error_rate_limited },
  INVITATION_UNAVAILABLE: {
    status: 404,
    message: m.error_invitation_unavailable,
  },
  INVALID_DATE_RANGE: { status: 400, message: m.error_invalid_date_range },
  INVALID_TIME_RANGE: { status: 400, message: m.error_invalid_time_range },
  INVALID_RECURRENCE: { status: 400, message: m.error_invalid_recurrence },
  MINISTRY_IN_USE: { status: 409, message: m.error_ministry_in_use },
  MINISTRY_NAME_IN_USE: {
    status: 409,
    message: m.error_ministry_name_in_use,
  },
  ROLE_NAME_IN_USE: { status: 409, message: m.error_role_name_in_use },
  ROLE_IN_USE: { status: 409, message: m.error_role_in_use },
  SECTOR_NAME_IN_USE: { status: 409, message: m.error_sector_name_in_use },
  SECTOR_IN_USE: { status: 409, message: m.error_sector_in_use },
  INSUFFICIENT_INVITATION_AUTHORITY: {
    status: 403,
    message: m.error_insufficient_invitation_authority,
  },
  ISOLATION_BREACH: { status: 409, message: m.error_isolation_breach },
  CROSS_MINISTRY_SCOPE: { status: 409, message: m.error_cross_ministry_scope },
  OVERLAPPING_CYCLE: { status: 409, message: m.error_overlapping_cycle },
  UNANSWERED_TEMPLATE_COLLISIONS: {
    status: 409,
    message: m.error_unanswered_template_collisions,
  },
  ILLEGAL_STATE_TRANSITION: {
    status: 409,
    message: m.error_illegal_state_transition,
  },
  EVENT_OUTSIDE_CYCLE: { status: 409, message: m.error_event_outside_cycle },
  EVENT_CANCELLED: { status: 409, message: m.error_event_cancelled },
  EVENT_TIME_BLOCK_CANCELLED: {
    status: 409,
    message: m.error_event_time_block_cancelled,
  },
  MOVE_WINDOW_CLOSED: { status: 409, message: m.error_move_window_closed },
  MOVE_UNCHANGED: { status: 409, message: m.error_move_unchanged },
  EDIT_WINDOW_CLOSED: { status: 409, message: m.error_edit_window_closed },
  TIME_IN_PAST: { status: 409, message: m.error_time_in_past },
  CYCLE_ALREADY_ENDED: {
    status: 409,
    message: m.error_cycle_already_ended,
  },
  PUBLIC_INFO_LOCKED: { status: 409, message: m.error_public_info_locked },
  ADMIN_CANCELLATION_WINDOW_CLOSED: {
    status: 409,
    message: m.error_admin_cancellation_window_closed,
  },
  EMPTY_CYCLE: { status: 409, message: m.error_empty_cycle },
  INVALID_CYCLE_EVENTS: { status: 409, message: m.error_invalid_cycle_events },
  LAST_REMAINING_EVENT_TIME_BLOCK: {
    status: 409,
    message: m.error_last_remaining_event_time_block,
  },
  CHURCH_OWNER_ROLE_FIXED: {
    status: 409,
    message: m.error_church_owner_role_fixed,
  },
  ACCESS_ROLE_NOT_GRANTABLE: {
    status: 422,
    message: m.error_access_role_not_grantable,
  },
  OWNERSHIP_RECEIVER_INVALID: {
    status: 422,
    message: m.error_ownership_receiver_invalid,
  },
  OWNERSHIP_TRANSFER_PENDING: {
    status: 409,
    message: m.error_ownership_transfer_pending,
  },
  OWNERSHIP_TRANSFER_NOT_PENDING: {
    status: 409,
    message: m.error_ownership_transfer_not_pending,
  },
  ACCOUNT_DELETION_REFUSED: {
    status: 409,
    message: m.error_account_deletion_refused,
  },
  ACCOUNT_DELETION_TRY_AGAIN: {
    status: 409,
    message: m.error_account_deletion_try_again,
  },
  INVITEE_ALREADY_CHURCH_MEMBER: {
    status: 409,
    message: m.error_invitee_already_church_member,
  },
  PENDING_CHURCH_INVITATION_EXISTS: {
    status: 409,
    message: m.error_pending_church_invitation_exists,
  },
  INVITEE_ALREADY_MINISTRY_MEMBER: {
    status: 409,
    message: m.error_invitee_already_ministry_member,
  },
  ADD_CHURCH_MEMBER_INSTEAD: {
    status: 409,
    message: m.error_add_church_member_instead,
  },
  ALREADY_MINISTRY_MEMBER: {
    status: 409,
    message: m.error_already_ministry_member,
  },
  VOLUNTEERS_IN_ANOTHER_CHURCH: {
    status: 409,
    message: m.error_volunteers_in_another_church,
  },
  PENDING_MINISTRY_INVITATION_EXISTS: {
    status: 409,
    message: m.error_pending_ministry_invitation_exists,
  },
  RESEND_COOLDOWN_ACTIVE: {
    status: 429,
    message: m.error_resend_cooldown_active,
  },
  RESEND_DAILY_CAP_EXCEEDED: {
    status: 429,
    message: m.error_resend_daily_cap_exceeded,
  },
  INVITATION_NOT_PENDING: {
    status: 409,
    message: m.error_invitation_not_pending,
  },
  INVALID_INVITATION_ROLE: {
    status: 422,
    message: m.error_invalid_invitation_role,
  },
  INVALID_MINISTRY_ROLE: {
    status: 422,
    message: m.error_invalid_ministry_role,
  },
  MINISTRY_ROLE_REQUIRED: {
    status: 409,
    message: m.error_ministry_role_required,
  },
  MINISTRY_MEMBERSHIP_INACTIVE: {
    status: 409,
    message: m.error_ministry_membership_inactive,
  },
  UNDO_WINDOW_CLOSED: { status: 409, message: m.error_undo_window_closed },
  LOGO_TOO_LARGE: { status: 413, message: m.error_logo_too_large },
  LOGO_TOO_SMALL: { status: 422, message: m.error_logo_too_small },
  LOGO_BAD_ASPECT_RATIO: {
    status: 422,
    message: m.error_logo_bad_aspect_ratio,
  },
  LOGO_UNSUPPORTED_TYPE: {
    status: 415,
    message: m.error_logo_unsupported_type,
  },
  LOGO_KEY_INVALID: { status: 422, message: m.error_logo_key_invalid },
  ACCOUNT_PHOTO_TOO_LARGE: {
    status: 413,
    message: m.error_account_photo_too_large,
  },
  ACCOUNT_PHOTO_TOO_SMALL: {
    status: 422,
    message: m.error_account_photo_too_small,
  },
  ACCOUNT_PHOTO_NOT_SQUARE: {
    status: 422,
    message: m.error_account_photo_not_square,
  },
  ACCOUNT_PHOTO_UNSUPPORTED_TYPE: {
    status: 415,
    message: m.error_account_photo_unsupported_type,
  },
  VALIDATION_ERROR: { status: 422, message: m.error_validation_error },
};
