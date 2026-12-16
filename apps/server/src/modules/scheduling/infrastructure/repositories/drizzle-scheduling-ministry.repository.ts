import { ministryParticipation, shift } from '@church/db';
import { and, eq } from 'drizzle-orm';
import type {
  ResolveParticipationMinistryInput,
  ResolveShiftMinistryInput,
  SchedulingMinistryRepository,
} from '../../domain/contracts/infrastructure/scheduling-ministry.repository';
import type { DrizzleSchedulingMinistryRepositoryInput } from './drizzle-scheduling-ministry.repository.types';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { isValidUuid } from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

/** The Ministry owning a Participation or Shift, read in the asked Church only. */
export class DrizzleSchedulingMinistryRepository
  implements SchedulingMinistryRepository
{
  constructor({ db }: DrizzleSchedulingMinistryRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  async resolveParticipationMinistry(
    input: ResolveParticipationMinistryInput,
  ): Promise<MinistryId | null> {
    if (!isValidUuid(input.participationId)) return null;
    const [row] = await this.db
      .select({ ministryId: ministryParticipation.ministryId })
      .from(ministryParticipation)
      .where(
        and(
          eq(ministryParticipation.id, input.participationId),
          eq(ministryParticipation.churchId, input.churchId),
        ),
      )
      .limit(1);
    return (row?.ministryId as MinistryId | undefined) ?? null;
  }

  async resolveShiftMinistry(
    input: ResolveShiftMinistryInput,
  ): Promise<MinistryId | null> {
    if (!isValidUuid(input.shiftId)) return null;
    const [row] = await this.db
      .select({ ministryId: ministryParticipation.ministryId })
      .from(shift)
      .innerJoin(
        ministryParticipation,
        eq(ministryParticipation.id, shift.participationId),
      )
      .where(
        and(
          eq(shift.id, input.shiftId),
          eq(shift.churchId, input.churchId),
          eq(ministryParticipation.churchId, input.churchId),
        ),
      )
      .limit(1);
    return (row?.ministryId as MinistryId | undefined) ?? null;
  }
}
