import {
  availabilityCheck,
  eventTimeBlock,
  ministryMembership,
  shift,
  unavailableShift,
} from '@church/db';
import { and, asc, eq, inArray, notInArray } from 'drizzle-orm';
import type {
  DeleteScopeUnavailableShiftsInput,
  ListUnavailableShiftsByCheckInput,
  ListUnavailableShiftsByChecksInput,
  ListUnavailableShiftsByParticipationInput,
  ListUnavailableShiftsByParticipationsInput,
  ListUnavailableShiftsByVolunteerForEventInput,
  ListUnavailableShiftsByVolunteersInput,
  ReplaceUnavailableShiftsForCheckInput,
  UnavailableShiftRepository,
} from '../../domain/contracts/infrastructure/unavailable-shift.repository';
import type { UnavailableShift } from '../../domain/entities/unavailable-shift';
import { mapUnavailableShift } from '../mappers/unavailable-shift.mapper';
import { actionable } from './drizzle-availability-check.repository';
import type {
  DrizzleUnavailableShiftRepositoryInput,
  RowsInput,
} from './drizzle-unavailable-shift.repository.types';
import {
  getClient,
  withChurchIsolation,
} from '@/modules/core/infrastructure/repositories/helpers';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

export class DrizzleUnavailableShiftRepository
  implements UnavailableShiftRepository
{
  constructor({ db }: DrizzleUnavailableShiftRepositoryInput) {
    this.db = db;
  }

  private readonly db: AnyDrizzleDb;

  private async rows({
    churchId,
    conditions,
    tx,
  }: RowsInput): Promise<UnavailableShift[]> {
    const rows = await getClient({ db: this.db, tx })
      .select({
        unavailableShift,
        volunteerId: ministryMembership.volunteerId,
        shiftStartTime: shift.startTime,
        shiftEndTime: shift.endTime,
      })
      .from(unavailableShift)
      .innerJoin(
        availabilityCheck,
        eq(availabilityCheck.id, unavailableShift.availabilityCheckId),
      )
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(shift, eq(shift.id, unavailableShift.shiftId))
      .where(
        and(
          withChurchIsolation({ table: unavailableShift, churchId }),
          actionable(),
          ...conditions,
        ),
      )
      .orderBy(asc(shift.startTime), asc(unavailableShift.id));
    return rows.map((row) =>
      mapUnavailableShift({ row: row.unavailableShift, joined: row }),
    );
  }

  async listByVolunteerForEvent({
    churchId,
    volunteerId,
    eventId,
    tx,
  }: ListUnavailableShiftsByVolunteerForEventInput): Promise<
    UnavailableShift[]
  > {
    const rows = await getClient({ db: this.db, tx })
      .select({
        unavailableShift,
        volunteerId: ministryMembership.volunteerId,
        shiftStartTime: shift.startTime,
        shiftEndTime: shift.endTime,
      })
      .from(unavailableShift)
      .innerJoin(
        availabilityCheck,
        eq(availabilityCheck.id, unavailableShift.availabilityCheckId),
      )
      .innerJoin(
        ministryMembership,
        eq(ministryMembership.id, availabilityCheck.ministryMembershipId),
      )
      .innerJoin(shift, eq(shift.id, unavailableShift.shiftId))
      .innerJoin(eventTimeBlock, eq(eventTimeBlock.id, shift.eventTimeBlockId))
      .where(
        and(
          withChurchIsolation({ table: unavailableShift, churchId }),
          actionable(),
          eq(ministryMembership.volunteerId, volunteerId),
          eq(eventTimeBlock.eventId, eventId),
        ),
      )
      .orderBy(asc(shift.startTime), asc(unavailableShift.id));
    return rows.map((row) =>
      mapUnavailableShift({ row: row.unavailableShift, joined: row }),
    );
  }

  async listByVolunteers({
    churchId,
    volunteerIds,
    tx,
  }: ListUnavailableShiftsByVolunteersInput): Promise<UnavailableShift[]> {
    if (volunteerIds.length === 0) return [];
    return this.rows({
      churchId,
      conditions: [inArray(ministryMembership.volunteerId, volunteerIds)],
      tx,
    });
  }

  listByParticipation({
    participationId,
    ...input
  }: ListUnavailableShiftsByParticipationInput): Promise<UnavailableShift[]> {
    return this.listByParticipations({
      ...input,
      participationIds: [participationId],
    });
  }

  async listByParticipations({
    churchId,
    participationIds,
    tx,
  }: ListUnavailableShiftsByParticipationsInput): Promise<UnavailableShift[]> {
    if (participationIds.length === 0) return [];
    return this.rows({
      churchId,
      conditions: [inArray(shift.participationId, participationIds)],
      tx,
    });
  }

  async listUnavailableShiftsByCheck(
    input: ListUnavailableShiftsByCheckInput,
  ): Promise<UnavailableShift[]> {
    return this.rows({
      churchId: input.churchId,
      conditions: [
        eq(unavailableShift.availabilityCheckId, input.availabilityCheckId),
      ],
      tx: input.tx,
    });
  }

  async listUnavailableShiftsByChecks({
    churchId,
    availabilityCheckIds,
    tx,
  }: ListUnavailableShiftsByChecksInput): Promise<UnavailableShift[]> {
    if (availabilityCheckIds.length === 0) return [];
    return this.rows({
      churchId,
      conditions: [
        inArray(unavailableShift.availabilityCheckId, availabilityCheckIds),
      ],
      tx,
    });
  }

  async replaceUnavailableShiftsForCheck(
    input: ReplaceUnavailableShiftsForCheckInput,
  ): Promise<void> {
    const client = getClient({ db: this.db, tx: input.tx });
    const conditions = [
      withChurchIsolation({
        table: unavailableShift,
        churchId: input.churchId,
      }),
      eq(unavailableShift.availabilityCheckId, input.availabilityCheckId),
    ];
    if (input.shiftIds.length > 0) {
      conditions.push(notInArray(unavailableShift.shiftId, input.shiftIds));
    }
    await client.delete(unavailableShift).where(and(...conditions));

    if (input.shiftIds.length === 0) return;

    await client
      .insert(unavailableShift)
      .values(
        input.shiftIds.map((shiftId) => ({
          churchId: input.churchId,
          availabilityCheckId: input.availabilityCheckId,
          shiftId,
        })),
      )
      .onConflictDoNothing();
  }

  async deleteScopeUnavailableShifts({
    churchId,
    eventTimeBlockIds,
    tx,
  }: DeleteScopeUnavailableShiftsInput): Promise<number> {
    if (eventTimeBlockIds.length === 0) return 0;
    const client = getClient({ db: this.db, tx });
    const scopeShifts = client
      .select({ id: shift.id })
      .from(shift)
      .where(
        and(
          withChurchIsolation({ table: shift, churchId }),
          inArray(shift.eventTimeBlockId, eventTimeBlockIds),
        ),
      );
    const deleted = await client
      .delete(unavailableShift)
      .where(
        and(
          withChurchIsolation({ table: unavailableShift, churchId }),
          inArray(unavailableShift.shiftId, scopeShifts),
        ),
      )
      .returning({ id: unavailableShift.id });
    return deleted.length;
  }
}
