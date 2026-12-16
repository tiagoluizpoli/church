import type { DomainError } from '@lunalabs/building-blocks';
import type { MinistryId, UserId } from '../domain/branded-ids';
import type {
  CycleSendInput,
  EventAddedInput,
  EventTimeBlockAddedInput,
  ICalendarChange,
} from '../domain/contracts/application/calendar-change';
import type { IChurchNotifications } from '../domain/contracts/application/church-notifications';
import type { IChurchRecipients } from '../domain/contracts/application/church-recipients';
import type {
  EnqueueEventAddedInput,
  SchedulingCalendarChangeDependencies,
} from '../domain/contracts/application/scheduling-calendar-change';
import type {
  IUsualSetupStaffingSeeder,
  SeedStaffingInput,
} from '../domain/contracts/application/usual-setup-staffing-seeder';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import type { VolunteerRepository } from '../domain/contracts/infrastructure/volunteer.repository';
import { DraftStaffingReconciliationRequiredError } from '../domain/errors';

/** Scheduling's answer to calendar changes: its staffing and notices. */
export class SchedulingCalendarChange implements ICalendarChange {
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly staffingSeeder: IUsualSetupStaffingSeeder;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly notifications: IChurchNotifications;
  private readonly shiftRepository: ShiftRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly recipients: IChurchRecipients;

  constructor({
    participationRepository,
    staffingSeeder,
    volunteerRepository,
    notifications,
    shiftRepository,
    churchRepository,
    recipients,
  }: SchedulingCalendarChangeDependencies) {
    this.participationRepository = participationRepository;
    this.staffingSeeder = staffingSeeder;
    this.volunteerRepository = volunteerRepository;
    this.notifications = notifications;
    this.shiftRepository = shiftRepository;
    this.churchRepository = churchRepository;
    this.recipients = recipients;
  }

  /**
   * No staffing row records its origin, so none can be proven provisional:
   * a Draft that already holds any is refused untouched, never replaced.
   */
  async guardSend({
    churchId,
    cycleId,
    tx,
  }: CycleSendInput): Promise<DomainError | undefined> {
    return (await this.participationRepository.hasCycleStaffing({
      churchId,
      cycleId,
      tx,
    }))
      ? new DraftStaffingReconciliationRequiredError({ cycleId })
      : undefined;
  }

  async previewSend(input: CycleSendInput): Promise<MinistryId[]> {
    return [
      ...(await this.staffingSeeder.plannedMinistryIds(
        await this.seedInput(input),
      )),
    ];
  }

  async applySend(input: CycleSendInput): Promise<void> {
    await this.staffingSeeder.seed(await this.seedInput(input));
    await this.enqueueCycleReady(input);
  }

  /**
   * One participation per active Ministry at its Schedule's stage; a sent
   * Cycle's Event added by hand tells their leaders (N10 add).
   */
  async applyEventAdded(input: EventAddedInput): Promise<void> {
    const ministries = await this.participationRepository.seedParticipations({
      churchId: input.churchId,
      cycleId: input.cycle.id,
      eventId: input.event.id,
      tx: input.tx,
    });
    if (input.cycle.state === 'sent' && input.actingUserId) {
      await this.enqueueEventAdded({
        ...input,
        actingUserId: input.actingUserId,
        ministries,
      });
    }
  }

  /**
   * One whole-block Shift per participation of the Event, served or not, as
   * before the extension point (both suspected bugs on #1655 kept).
   */
  async applyEventTimeBlockAdded({
    churchId,
    eventTimeBlock,
    tx,
  }: EventTimeBlockAddedInput): Promise<void> {
    await this.shiftRepository.createForEventTimeBlock({
      churchId,
      eventTimeBlock,
      tx,
    });
  }

  /** N10 add: one outbox row per recipient, in the planning transaction. */
  private async enqueueEventAdded({
    churchId,
    actingUserId,
    church,
    cycle,
    event,
    ministries,
    tx,
  }: EnqueueEventAddedInput): Promise<void> {
    const adminName =
      (await this.churchRepository.findUserName({
        userId: actingUserId,
        tx,
      })) ?? '';
    const recipients = await this.recipients.eventChangedRecipients({
      tx,
      churchId,
      ministryIds: ministries.map(({ id }) => id),
      actingUserId,
    });
    for (const { ministryIds, ...recipient } of recipients) {
      await this.notifications.enqueue({
        tx,
        kind: 'event_changed',
        to: [recipient],
        data: {
          cycleId: cycle.id,
          cycleName: cycle.name,
          eventId: event.id,
          eventTitle: event.title,
          adminName,
          churchName: church.name,
          churchTimezone: church.timezone,
          ministries: ministries.filter(({ id }) => ministryIds.includes(id)),
          change: { kind: 'add', start: event.start, end: event.end },
        },
      });
    }
  }

  /** The pre-fill input for every block of the Events Send schedules. */
  private async seedInput({
    churchId,
    draftEvents,
    timeZone,
    tx,
  }: CycleSendInput): Promise<SeedStaffingInput> {
    return {
      churchId,
      eventTimeBlocks: draftEvents.flatMap((eventGroup) =>
        eventGroup.eventTimeBlocks.map((eventTimeBlock) => ({
          eventId: eventGroup.event.id,
          eventTimeBlockId: eventTimeBlock.id,
          sourceTemplateTimeBlockId: eventTimeBlock.sourceTemplateTimeBlockId,
          startTime: eventTimeBlock.startTime,
          endTime: eventTimeBlock.endTime,
        })),
      ),
      setup: await this.staffingSeeder.loadSetup({ churchId, timeZone, tx }),
      tx,
    };
  }

  /**
   * N2 for each User actively leading an active Ministry now, listing those
   * Ministries; whether they were pre-filled does not matter. No admin
   * fallback: a Church without leaders still sends.
   */
  private async enqueueCycleReady({
    churchId,
    cycleId,
    tx,
  }: CycleSendInput): Promise<void> {
    const leaderships =
      await this.volunteerRepository.listActiveMinistryLeaderships({
        churchId,
        tx,
      });
    const ministryIdsByUser = new Map<UserId, MinistryId[]>();
    for (const { userId, ministryId } of leaderships) {
      const ministryIds = ministryIdsByUser.get(userId) ?? [];
      if (!ministryIds.includes(ministryId)) ministryIds.push(ministryId);
      ministryIdsByUser.set(userId, ministryIds);
    }

    for (const [userId, ministryIds] of ministryIdsByUser) {
      await this.notifications.enqueue({
        tx,
        kind: 'cycle_ready_to_prepare',
        to: [{ userId, churchId }],
        data: { cycleId, ministryIds },
      });
    }
  }
}
