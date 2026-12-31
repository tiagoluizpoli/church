import type { IScheduleBaseline } from '../domain/contracts/application/schedule-baseline';
import type {
  FindOpenCoverInput,
  ISwapRequestCoverNotices,
  OpenCover,
  SendCoverNoticesInput,
  SwapRequestCoverNoticesDependencies,
} from '../domain/contracts/application/swap-request-cover-notices';
import type { SwapRequestRepository } from '../domain/contracts/infrastructure/swap-request.repository';
import type { ScheduleAssignmentSnapshot } from '../domain/schedule-last-told';
import type { SchedulingNotificationRequestSchemas } from '../domain/scheduling-notification-kinds';
import type { IChurchNotifications } from '@/modules/core/domain/contracts/application/church-notifications';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';

/** The Shift line a Swap request Notification freezes. */
function shiftLine({
  eventTitle,
  roleName,
  sectorName,
  startsAt,
  endsAt,
}: ScheduleAssignmentSnapshot) {
  return { eventTitle, roleName, sectorName, startsAt, endsAt };
}

export class SwapRequestCoverNotices implements ISwapRequestCoverNotices {
  private readonly churchRepository: ChurchRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly swapRequestRepository: SwapRequestRepository;
  private readonly volunteerRepository: VolunteerRepository;
  private readonly notifications: IChurchNotifications<SchedulingNotificationRequestSchemas>;
  private readonly scheduleBaseline: IScheduleBaseline;

  constructor({
    churchRepository,
    ministryRepository,
    swapRequestRepository,
    volunteerRepository,
    notifications,
    scheduleBaseline,
  }: SwapRequestCoverNoticesDependencies) {
    this.churchRepository = churchRepository;
    this.ministryRepository = ministryRepository;
    this.swapRequestRepository = swapRequestRepository;
    this.volunteerRepository = volunteerRepository;
    this.notifications = notifications;
    this.scheduleBaseline = scheduleBaseline;
  }

  async findOpen({
    churchId,
    assignment,
    tx,
  }: FindOpenCoverInput): Promise<OpenCover | null> {
    const request = await this.swapRequestRepository.findOpenByAssignment({
      churchId,
      assignmentId: assignment.id,
      tx,
    });
    if (!request) return null;
    // Frozen before the edit: a removal or replacement deletes the Assignment.
    const spot = await this.scheduleBaseline.snapshot({
      churchId,
      assignment,
      tx,
    });
    return { request, assignment, spot };
  }

  async send({
    churchId,
    cover,
    actorId,
    after,
    hold,
    message,
    placedMessage,
    tx,
  }: SendCoverNoticesInput): Promise<void> {
    const { request, assignment, spot } = cover;
    const { ministryId, cycleId } = spot;
    const { volunteerId } = assignment;
    // Never on a place a deleted account holds: its requests went with the account.
    if (volunteerId === null) return;
    const [church, ministry, leaderName] = await Promise.all([
      this.churchRepository.getById({ id: churchId, tx }),
      this.ministryRepository.getById({ churchId, id: ministryId, tx }),
      this.churchRepository.findUserName({ userId: actorId, tx }),
    ]);
    const placed =
      after &&
      (await this.scheduleBaseline.snapshot({
        churchId,
        assignment: after,
        tx,
      }));
    const moved = after?.volunteerId === volunteerId;
    await this.scheduleBaseline.recordTold({
      churchId,
      ministryId,
      cycleId,
      volunteerId,
      removedAssignmentId: assignment.id,
      ...(moved && placed ? { told: placed.snapshot } : {}),
      tx,
    });
    await this.notifications.enqueue({
      tx,
      kind: 'swap_request_covered',
      to: [{ userId: request.raisedBy, churchId }],
      data: {
        swapRequestId: request.id,
        ministryId,
        ministryName: ministry.name,
        churchName: church.name,
        leaderName: leaderName ?? '',
        churchTimezone: church.timezone,
        shift: shiftLine(spot.snapshot),
        ...(message ? { message } : {}),
      },
      named: { leader: actorId },
      ...(hold ? { hold } : {}),
    });
    const newcomerId = after?.volunteerId ?? null;
    if (!after || !placed || moved || newcomerId === null) return;
    await this.scheduleBaseline.recordTold({
      churchId,
      ministryId,
      cycleId,
      volunteerId: newcomerId,
      told: placed.snapshot,
      tx,
    });
    await this.swapRequestRepository.markReplacement({
      churchId,
      swapRequestId: request.id,
      assignmentId: after.id,
      tx,
    });
    const newcomer = await this.volunteerRepository.getById({
      churchId,
      id: newcomerId,
      tx,
    });
    await this.notifications.enqueue({
      tx,
      kind: 'swap_request_placed',
      to: [{ userId: newcomer.userId, churchId }],
      data: {
        assignmentId: after.id,
        ministryId,
        ministryName: ministry.name,
        churchName: church.name,
        churchTimezone: church.timezone,
        shift: shiftLine(placed.snapshot),
        ...(placedMessage ? { message: placedMessage } : {}),
      },
      named: { leader: actorId },
      ...(hold ? { hold } : {}),
    });
  }
}
