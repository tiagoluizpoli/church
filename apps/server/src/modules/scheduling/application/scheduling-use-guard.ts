import { now } from '@lunalabs/time';
import type { AssertUsesSchedulingInput } from '../domain/contracts/application/scheduling-use-guard';
import { MinistryNotServingError } from '../domain/errors/ministry-not-serving';

/**
 * Whether the Ministry serves Volunteer Scheduling or is stopping; a stopped
 * one is refused with `MinistryNotServingError`. What it configured stays.
 */
export async function assertUsesScheduling({
  churchId,
  ministryId,
  ministryRepository,
  ministrySchedulingSettingsRepository,
  tx,
}: AssertUsesSchedulingInput): Promise<'serving' | 'stopping'> {
  const serving = await ministrySchedulingSettingsRepository.listServing({
    churchId,
    ministryIds: [ministryId],
    tx,
  });
  if (serving.length > 0) return 'serving';
  const underWay = await ministryRepository.listUnendedParticipationCycles({
    churchId,
    ministryId,
    now: now(),
    tx,
  });
  if (underWay.length === 0) throw new MinistryNotServingError();
  return 'stopping';
}
