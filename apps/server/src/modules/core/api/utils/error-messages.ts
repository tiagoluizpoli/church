import { m } from '@church/i18n/messages';
import type { DomainError } from '@lunalabs/building-blocks';
import type {
  ArchiveBlocker,
  RemovableArchiveUse,
} from '@/modules/core/domain/archive-blockers';
import { EventGraphRuleError } from '@/modules/core/domain/errors/event-graph-rule';
import {
  EventOutsideCycleError,
  type OutsideEventReference,
} from '@/modules/core/domain/errors/event-outside-cycle';
import { InvalidCycleEventsError } from '@/modules/core/domain/errors/invalid-cycle-events';
import { ItemUsedWhileLockedError } from '@/modules/core/domain/errors/item-used-while-locked';
import { MinistryInUseError } from '@/modules/core/domain/errors/ministry-in-use';
import {
  type ConflictingCycleReference,
  OverlappingCycleError,
} from '@/modules/core/domain/errors/overlapping-cycle';
import {
  type ExistingInvitationReference,
  PendingMinistryInvitationExistsError,
} from '@/modules/core/domain/errors/pending-ministry-invitation-exists';
import { RoleInUseError } from '@/modules/core/domain/errors/role-in-use';
import { SectorInUseError } from '@/modules/core/domain/errors/sector-in-use';
import {
  type TemplateCollisionReference,
  UnansweredTemplateCollisionsError,
} from '@/modules/core/domain/errors/unanswered-template-collisions';
import type { ErrorMessage } from '@/shared/api/utils/error-table.types';
import {
  type ValidationReason,
  ValidationRuleError,
} from '@/shared/domain/errors/validation-rule-error';

/** Core's validation reasons; Scheduling words the rest, and together they cover the list. */
export const CORE_REASON_MESSAGES = {
  DUPLICATE_TEMPLATE_NAME: m.error_validation_duplicate_template_name,
  DUPLICATE_TEMPLATE_BLOCK_LABEL:
    m.error_validation_duplicate_template_block_label,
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
  CANCEL_CONFIRMATION: m.error_validation_cancel_confirmation,
  PLACE_ADDRESS_NOT_FOUND: m.error_validation_place_address_not_found,
} satisfies Partial<Record<ValidationReason, ErrorMessage>>;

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
    error instanceof MinistryInUseError ||
    error instanceof ItemUsedWhileLockedError
    ? error.blockers
    : undefined;
}

/** The Ministries whose Configuração padrão a confirmed archive changes, also sent to the client. */
export function archiveRemovable(
  error: DomainError,
): RemovableArchiveUse[] | undefined {
  return (error instanceof SectorInUseError ||
    error instanceof RoleInUseError) &&
    error.removable.length > 0
    ? error.removable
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

/** The Cycle's Events whose saved graph Open refuses, also sent to the client. */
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
