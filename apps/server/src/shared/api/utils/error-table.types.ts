import type { Locale } from '@church/i18n/runtime';

export interface ErrorMessageOptions {
  locale: Locale;
}

// named-parameters-ignore: Paraglide generated message signature (inputs, options)
export type ErrorMessage = (
  inputs: Record<string, never>,
  options: ErrorMessageOptions,
) => string;

export interface ErrorEntry {
  status: number;
  message: ErrorMessage;
}

/** Codes a controller refuses with; 401/403/404 meaning is ADR-0009's. */
export type RefusalCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'MODULE_OFF'
  | 'MODULE_LOCKED'
  | 'MODULE_NOT_SWITCHABLE'
  | 'MODULE_TURN_OFF_NOT_PENDING'
  | 'MODULE_TURN_OFF_AUTOMATIC'
  | 'TERMS_NOT_ACCEPTED'
  | 'MODULE_PRICE_MISSING'
  | 'BILL_PRICE_MISSING'
  | 'BILL_NOT_PAYABLE'
  | 'BILL_OVERDUE'
  | 'MODULE_TURN_ON_BLOCKED'
  | 'PIX_AUTOMATIC_OFF'
  | 'PIX_AUTOMATIC_ACTIVE'
  | 'NOT_FOUND'
  | 'ACTIVE_CHURCH_SELECTION_REQUIRED'
  | 'RATE_LIMITED'
  | 'INVITATION_UNAVAILABLE'
  | 'CHURCH_OWNER_ROLE_FIXED'
  | 'ACCESS_ROLE_NOT_GRANTABLE'
  | 'OWNERSHIP_RECEIVER_INVALID'
  | 'OWNERSHIP_TRANSFER_PENDING'
  | 'OWNERSHIP_TRANSFER_NOT_PENDING'
  | 'DOCUMENT_INVALID';

/** Core's domain codes that become an HTTP response. */
export type CoreDomainCode =
  | 'INVALID_DATE_RANGE'
  | 'INVALID_TIME_RANGE'
  | 'INVALID_RECURRENCE'
  | 'MINISTRY_NOT_FOUND'
  | 'MINISTRY_NAME_IN_USE'
  | 'MINISTRY_IN_USE'
  | 'ROLE_NAME_IN_USE'
  | 'ROLE_IN_USE'
  | 'SECTOR_NAME_IN_USE'
  | 'SECTOR_IN_USE'
  | 'INSUFFICIENT_INVITATION_AUTHORITY'
  | 'ISOLATION_BREACH'
  | 'CROSS_MINISTRY_SCOPE'
  | 'OVERLAPPING_CYCLE'
  | 'UNANSWERED_TEMPLATE_COLLISIONS'
  | 'ILLEGAL_STATE_TRANSITION'
  | 'EVENT_OUTSIDE_CYCLE'
  | 'EVENT_CANCELLED'
  | 'EVENT_TIME_BLOCK_CANCELLED'
  | 'MOVE_WINDOW_CLOSED'
  | 'MOVE_UNCHANGED'
  | 'EDIT_WINDOW_CLOSED'
  | 'TIME_IN_PAST'
  | 'CYCLE_ALREADY_ENDED'
  | 'PUBLIC_INFO_LOCKED'
  | 'ADMIN_CANCELLATION_WINDOW_CLOSED'
  | 'EMPTY_CYCLE'
  | 'INVALID_CYCLE_EVENTS'
  | 'LAST_REMAINING_EVENT_TIME_BLOCK'
  | 'INVITEE_ALREADY_CHURCH_MEMBER'
  | 'INVITEE_ALREADY_MINISTRY_MEMBER'
  | 'ADD_CHURCH_MEMBER_INSTEAD'
  | 'ALREADY_MINISTRY_MEMBER'
  | 'VOLUNTEERS_IN_ANOTHER_CHURCH'
  | 'PENDING_CHURCH_INVITATION_EXISTS'
  | 'PENDING_MINISTRY_INVITATION_EXISTS'
  | 'RESEND_COOLDOWN_ACTIVE'
  | 'RESEND_DAILY_CAP_EXCEEDED'
  | 'INVITATION_NOT_PENDING'
  | 'INVALID_INVITATION_ROLE'
  | 'INVALID_MINISTRY_ROLE'
  | 'MINISTRY_ROLE_REQUIRED'
  | 'MINISTRY_MEMBERSHIP_INACTIVE'
  | 'UNDO_WINDOW_CLOSED'
  | 'LOGO_TOO_LARGE'
  | 'LOGO_TOO_SMALL'
  | 'LOGO_BAD_ASPECT_RATIO'
  | 'LOGO_UNSUPPORTED_TYPE'
  | 'LOGO_KEY_INVALID'
  | 'VALIDATION_ERROR';

/** The codes this table answers: refusals and Core's domain codes. */
export type CoreErrorCode = RefusalCode | CoreDomainCode;

export interface ErrorStatusInput {
  code: string;
}

export interface ErrorMessageInput {
  code: string;
  locale: Locale;
}
