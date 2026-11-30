import { z } from 'zod';
import {
  AssignmentId,
  AvailabilityCheckId,
  ChurchInvitationId,
  CycleId,
  EventId,
  EventTemplateId,
  EventTimeBlockId,
  MinistryId,
  MinistryInvitationId,
  MinistryParticipationId,
  NotificationId,
  RoleId,
  SectorId,
  ShiftId,
  SwapRequestId,
  TemplateTimeBlockId,
} from '../../domain/branded-ids';

/**
 * The one UUID rule for every id the API reads or returns (#1262, #1263): an
 * RFC 9562 UUID, any version 1-8, variant 8/9/a/b, or the nil UUID; `z.uuid()`
 * also admits the max UUID. It is the rule the domain schemas use. Every id
 * the system issues is a v4 UUID, so it passes. A malformed or non-RFC path or query id is refused by the standard
 * validation response before any handler runs.
 */
export const idSchema = z.uuid();

/*
 * One schema per id type a path or query names: the strict rule above, then
 * the branded domain id, so handlers receive typed ids and never wrap them.
 */
export const assignmentIdSchema = idSchema.transform(AssignmentId.from);
export const availabilityCheckIdSchema = idSchema.transform(
  AvailabilityCheckId.from,
);
export const churchInvitationIdSchema = idSchema.transform(
  ChurchInvitationId.from,
);
export const cycleIdSchema = idSchema.transform(CycleId.from);
export const eventIdSchema = idSchema.transform(EventId.from);
export const eventTemplateIdSchema = idSchema.transform(EventTemplateId.from);
export const eventTimeBlockIdSchema = idSchema.transform(EventTimeBlockId.from);
export const ministryIdSchema = idSchema.transform(MinistryId.from);
export const ministryInvitationIdSchema = idSchema.transform(
  MinistryInvitationId.from,
);
export const ministryParticipationIdSchema = idSchema.transform(
  MinistryParticipationId.from,
);
export const notificationIdSchema = idSchema.transform(NotificationId.from);
export const roleIdSchema = idSchema.transform(RoleId.from);
export const sectorIdSchema = idSchema.transform(SectorId.from);
export const shiftIdSchema = idSchema.transform(ShiftId.from);
export const swapRequestIdSchema = idSchema.transform(SwapRequestId.from);
export const templateTimeBlockIdSchema = idSchema.transform(
  TemplateTimeBlockId.from,
);

/** Every route under `/ministries/:ministryId`. */
export const ministryParamsSchema = z.object({ ministryId: ministryIdSchema });

/** Every route under `.../assignments/:assignmentId`. */
export const assignmentParamsSchema = z.object({
  assignmentId: assignmentIdSchema,
});
