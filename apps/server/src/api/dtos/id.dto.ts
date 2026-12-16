import { NotificationId } from '@lunalabs/notifications';
import { z } from 'zod';
import { ChurchInvitationId } from '../../domain/branded-ids/church-invitation-id';
import { CycleId } from '../../domain/branded-ids/cycle-id';
import { EventId } from '../../domain/branded-ids/event-id';
import { EventTemplateId } from '../../domain/branded-ids/event-template-id';
import { EventTimeBlockId } from '../../domain/branded-ids/event-time-block-id';
import { MinistryId } from '../../domain/branded-ids/ministry-id';
import { MinistryInvitationId } from '../../domain/branded-ids/ministry-invitation-id';
import { RoleId } from '../../domain/branded-ids/role-id';
import { SectorId } from '../../domain/branded-ids/sector-id';
import { TemplateTimeBlockId } from '../../domain/branded-ids/template-time-block-id';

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
export const notificationIdSchema = idSchema.transform(NotificationId.from);
export const roleIdSchema = idSchema.transform(RoleId.from);
export const sectorIdSchema = idSchema.transform(SectorId.from);
export const templateTimeBlockIdSchema = idSchema.transform(
  TemplateTimeBlockId.from,
);

/** Every route under `/ministries/:ministryId`. */
export const ministryParamsSchema = z.object({ ministryId: ministryIdSchema });
