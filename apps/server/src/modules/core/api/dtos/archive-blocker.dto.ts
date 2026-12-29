import { z } from 'zod';
import { errorResponseSchema } from '@/shared/api/dtos/error-response.dto';

const blockerMinistry = {
  ministryId: z.string(),
  ministryName: z.string(),
};

export const archiveBlockerSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('cycle'),
    ...blockerMinistry,
    cycleId: z.string(),
    cycleName: z.string(),
    held: z.boolean(),
  }),
  z.object({
    kind: z.literal('requirement'),
    ...blockerMinistry,
    cycleId: z.string(),
    cycleName: z.string(),
    eventId: z.string(),
    eventTimeBlockId: z.string(),
  }),
  z.object({
    kind: z.literal('usual_setup'),
    ...blockerMinistry,
    templateTimeBlockId: z.string(),
  }),
]);

/** A Ministry whose usual setup a confirmed archive changes. */
export const removableArchiveUseSchema = z.object(blockerMinistry);

/** A 409 archive refusal: the localized envelope plus where the item is used. */
export const archiveBlockedResponseSchema = errorResponseSchema.extend({
  blockers: z.array(archiveBlockerSchema),
});

/**
 * A Role or Sector archive's 409. `removable`, only while Volunteer
 * Scheduling is off or not used by the Ministry and nothing blocks, lists what an archive with
 * `confirmRemoval` removes.
 */
export const itemArchiveBlockedResponseSchema =
  archiveBlockedResponseSchema.extend({
    removable: z.array(removableArchiveUseSchema).optional(),
  });

/** No body, as before, or the confirmation that removes the removable uses. */
export const archiveBodySchema = z
  .object({ confirmRemoval: z.boolean().optional() })
  .nullish();
