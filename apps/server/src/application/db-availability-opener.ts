import {
  compareCalendarDays,
  now,
  parseTimeOfDay,
  toDate,
  today,
  toInstant,
} from '@church/time';
import type {
  AskingScheduleLock,
  DbAvailabilityOpenerDependencies,
  IAvailabilityOpener,
  ListPublishedSchedulesInput,
  LockAskingScheduleInput,
  LockMinistrySchedulesForOpenerInput,
  OpenAvailabilityInput,
  OpenAvailabilityResult,
  OpenedCheck,
  PublishedScheduleCycle,
  ScheduleOpening,
  SettleScheduleInput,
} from '../domain/contracts/application/availability-opener';
import type { AvailabilityCheckRepository } from '../domain/contracts/infrastructure/availability-check.repository';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { CycleRepository } from '../domain/contracts/infrastructure/cycle.repository';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import { deriveScheduleStage } from '../domain/entities/ministry-participation';
import { scheduleAskingRefusal } from '../domain/services/scheduling/schedule-asking';

export class DbAvailabilityOpener implements IAvailabilityOpener {
  private readonly availabilityCheckRepository: AvailabilityCheckRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly cycleRepository: CycleRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly churchRepository: ChurchRepository;

  constructor({
    availabilityCheckRepository,
    participationRepository,
    cycleRepository,
    ministryRepository,
    churchRepository,
  }: DbAvailabilityOpenerDependencies) {
    this.availabilityCheckRepository = availabilityCheckRepository;
    this.participationRepository = participationRepository;
    this.cycleRepository = cycleRepository;
    this.ministryRepository = ministryRepository;
    this.churchRepository = churchRepository;
  }

  async open({
    churchId,
    ministryId,
    ministryMembershipIds,
    cycleId,
    path,
    withdrawOnPublished = false,
    tx,
  }: OpenAvailabilityInput): Promise<OpenAvailabilityResult> {
    const membershipIds = [...new Set(ministryMembershipIds)];
    if (membershipIds.length === 0) return { schedules: [] };

    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const cycleIds = cycleId
      ? [cycleId]
      : await this.availabilityCheckRepository.listAskedCycleIds({
          churchId,
          ministryId,
          tx,
        });
    const schedules: ScheduleOpening[] = [];
    // In Cycle id order, the one lock order every caller keeps.
    for (const askedCycleId of cycleIds) {
      const { refusal, cycleName } = await this.lockAskingSchedule({
        churchId,
        ministryId,
        cycleId: askedCycleId,
        timeZone,
        tx,
      });
      const withdrawsOnly =
        refusal === 'published' && path === 'settle' && withdrawOnPublished;
      if (refusal && !withdrawsOnly) continue;
      schedules.push(
        await this.settleSchedule({
          churchId,
          ministryId,
          cycleId: askedCycleId,
          cycleName,
          ministryMembershipIds: membershipIds,
          path,
          asking: !refusal,
          tx,
        }),
      );
    }
    return { schedules };
  }

  async lockAskingSchedule({
    churchId,
    ministryId,
    cycleId,
    timeZone,
    tx,
  }: LockAskingScheduleInput): Promise<AskingScheduleLock> {
    await this.ministryRepository.lockActive({
      churchId,
      ministryId,
      strength: 'share',
      tx,
    });
    const cycle = await this.cycleRepository.getById({ churchId, cycleId, tx });
    const scope = { churchId, ministryId, cycleId, tx };
    await this.participationRepository.lockSchedule(scope);
    // Read after the lock. A cancelled Event's rows do not count; a cancelled
    // block's do, since Ask moves every participation of the Schedule together.
    const servingRows =
      await this.participationRepository.listScheduleServingStates({
        churchId,
        ministryIds: [ministryId],
        cycleIds: [cycleId],
        tx,
      });
    const askRecord =
      await this.availabilityCheckRepository.findAskRecord(scope);
    const refusal = scheduleAskingRefusal({
      cycle,
      churchToday: today({ instant: now(), timeZone }),
      servingStates: servingRows.map(({ state }) => state),
      asked: askRecord !== null,
    });
    return { cycleName: cycle.name, refusal, askRecord };
  }

  async lockMinistrySchedules({
    churchId,
    ministryId,
    tx,
  }: LockMinistrySchedulesForOpenerInput): Promise<void> {
    await this.ministryRepository.lockActive({
      churchId,
      ministryId,
      strength: 'share',
      tx,
    });
    await this.participationRepository.lockMinistrySchedules({
      churchId,
      ministryId,
      tx,
    });
  }

  async listPublishedSchedules({
    churchId,
    ministryId,
    tx,
  }: ListPublishedSchedulesInput): Promise<PublishedScheduleCycle[]> {
    const { timezone: timeZone } = await this.churchRepository.getById({
      id: churchId,
      tx,
    });
    const churchToday = today({ instant: now(), timeZone });
    // Every Cycle whose last day is today or later, at the Church's today.
    const cycles = await this.cycleRepository.list({
      churchId,
      from: toDate({
        instant: toInstant({
          day: churchToday,
          time: parseTimeOfDay({ value: '00:00' }),
          timeZone: 'UTC',
        }),
      }),
      tx,
    });
    if (cycles.length === 0) return [];
    const servingRows =
      await this.participationRepository.listScheduleServingStates({
        churchId,
        ministryIds: [ministryId],
        cycleIds: cycles.map(({ id }) => id),
        tx,
      });
    return cycles
      .filter(
        ({ id }) =>
          deriveScheduleStage({
            servingStates: servingRows
              .filter((row) => row.cycleId === id)
              .map(({ state }) => state),
          }) === 'published',
      )
      .sort(
        (left, right) =>
          compareCalendarDays({
            left: left.startDate,
            right: right.startDate,
          }) || left.id.localeCompare(right.id),
      )
      .map(({ id, name }) => ({ cycleId: id, cycleName: name }));
  }

  /** Brings one Schedule's checks in line with eligibility. */
  private async settleSchedule({
    churchId,
    ministryId,
    cycleId,
    cycleName,
    ministryMembershipIds,
    path,
    asking,
    tx,
  }: SettleScheduleInput): Promise<ScheduleOpening> {
    // Share-locks the eligible memberships, after the Schedule lock.
    const eligible =
      await this.availabilityCheckRepository.listEligibleMemberships({
        churchId,
        ministryId,
        cycleId,
        ministryMembershipIds,
        tx,
      });
    const eligibleIds = new Set(
      eligible.map(({ ministryMembershipId }) => ministryMembershipId),
    );
    const existing =
      await this.availabilityCheckRepository.listMembershipChecks({
        churchId,
        cycleId,
        ministryMembershipIds,
        tx,
      });
    const withCheck = new Set(
      existing.map(({ ministryMembershipId }) => ministryMembershipId),
    );
    const settles = path === 'settle';
    const toReopen = existing.filter(
      (check) =>
        settles &&
        asking &&
        check.withdrawn &&
        eligibleIds.has(check.ministryMembershipId),
    );
    const toWithdraw = existing.filter(
      (check) =>
        settles &&
        !check.withdrawn &&
        !eligibleIds.has(check.ministryMembershipId),
    );

    const missing = ministryMembershipIds.filter(
      (id) => asking && eligibleIds.has(id) && !withCheck.has(id),
    );
    const moved = settles
      ? await this.availabilityCheckRepository.moveWithdrawnChecks({
          churchId,
          cycleId,
          ministryMembershipIds: missing,
          tx,
        })
      : [];
    const movedTo = new Set(
      moved.map(({ ministryMembershipId }) => ministryMembershipId),
    );
    const created = await this.availabilityCheckRepository.createMany({
      churchId,
      checks: missing
        .filter((id) => !movedTo.has(id))
        .map((ministryMembershipId) => ({ cycleId, ministryMembershipId })),
      tx,
    });
    const reopening: OpenedCheck[] = [
      ...toReopen.map(({ checkId, ministryMembershipId }) => ({
        checkId,
        ministryMembershipId,
      })),
      ...moved,
    ];
    const reopenedIds = new Set(
      await this.availabilityCheckRepository.reopenChecks({
        churchId,
        checkIds: reopening.map(({ checkId }) => checkId),
        tx,
      }),
    );
    const withdrawnIds = new Set(
      await this.availabilityCheckRepository.withdrawChecks({
        churchId,
        checkIds: toWithdraw.map(({ checkId }) => checkId),
        withdrawnAt: toDate({ instant: now() }),
        tx,
      }),
    );

    return {
      cycleId,
      cycleName,
      created: created.map<OpenedCheck>((check) => ({
        checkId: check.id,
        ministryMembershipId: check.ministryMembershipId,
      })),
      reopened: reopening.filter(({ checkId }) => reopenedIds.has(checkId)),
      withdrawn: toWithdraw
        .filter(({ checkId }) => withdrawnIds.has(checkId))
        .map(({ checkId, ministryMembershipId }) => ({
          checkId,
          ministryMembershipId,
        })),
    };
  }
}
