import { z } from 'zod';

/**
 * The one UUID rule for every id the API reads or returns: an RFC 9562 UUID
 * (version digit 1-8, variant digit 8, 9, a or b), the nil or the max UUID: the
 * rule the domain schemas use. Every id the system issues is a v4 UUID, so it
 * passes. A malformed or non-RFC path or query id is refused by the standard
 * validation response before any handler runs.
 */
export const idSchema = z.uuid();

/** Every route under `/ministries/:ministryId`. */
export const ministryParamsSchema = z.object({ ministryId: idSchema });

/** Every route under `.../assignments/:assignmentId`. */
export const assignmentParamsSchema = z.object({ assignmentId: idSchema });
