import type {
  FindToldInput,
  IScheduleBaseline,
  RecordToldChangeInput,
  ScheduleBaselineDependencies,
  ScheduledAssignmentSnapshot,
  SnapshotAssignmentInput,
} from '../domain/contracts/application/schedule-baseline';
import type { MinistryParticipationRepository } from '../domain/contracts/infrastructure/ministry-participation.repository';
import type { ShiftRepository } from '../domain/contracts/infrastructure/shift.repository';
import {
  type ScheduleAssignmentSnapshot,
  toAssignmentSnapshot,
} from '../domain/schedule-last-told';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';

/**
 * The last-told baseline's writes outside a send: a change someone was told
 * about at once (a Swap request cover) is recorded as told, so schedule
 * updated never repeats it.
 */
export class ScheduleBaseline implements IScheduleBaseline {
  private readonly eventRepository: EventRepository;
  private readonly participationRepository: MinistryParticipationRepository;
  private readonly roleRepository: RoleRepository;
  private readonly shiftRepository: ShiftRepository;

  constructor({
    eventRepository,
    participationRepository,
    roleRepository,
    shiftRepository,
  }: ScheduleBaselineDependencies) {
    this.eventRepository = eventRepository;
    this.participationRepository = participationRepository;
    this.roleRepository = roleRepository;
    this.shiftRepository = shiftRepository;
  }

  async snapshot({
    churchId,
    assignment,
    tx,
  }: SnapshotAssignmentInput): Promise<ScheduledAssignmentSnapshot> {
    const { participationId, shiftId } = assignment;
    if (!participationId || !shiftId)
      throw new Error('Assignment is missing its schedule reference');
    const participation = await this.participationRepository.getById({
      churchId,
      participationId,
      tx,
    });
    const [event, shift, requirement, role] = await Promise.all([
      this.eventRepository.getById({
        churchId,
        eventId: participation.eventId,
        tx,
      }),
      this.shiftRepository.getById({ churchId, shiftId, tx }),
      this.shiftRepository.getRequirementForShift({
        churchId,
        shiftId,
        shiftRequirementId: assignment.shiftRequirementId,
        tx,
      }),
      this.roleRepository.getById({ churchId, id: assignment.roleId, tx }),
    ]);
    return {
      ministryId: participation.ministryId,
      cycleId: event.cycleId,
      snapshot: toAssignmentSnapshot({
        assignment,
        event,
        shift,
        requirement,
        role,
      }),
    };
  }

  async recordTold({
    churchId,
    ministryId,
    cycleId,
    volunteerId,
    removedAssignmentId,
    told,
    tx,
  }: RecordToldChangeInput): Promise<void> {
    const rows = await this.participationRepository.listScheduleLastTold({
      churchId,
      ministryId,
      cycleId,
      tx,
    });
    // Never told: its first send tells everything anyway.
    if (rows.length === 0) return;
    const own = rows.find((row) => row.volunteerId === volunteerId);
    if (!own && !told) return;
    const kept = (own?.assignments ?? []).filter(
      ({ assignmentId }) =>
        assignmentId !== removedAssignmentId &&
        assignmentId !== told?.assignmentId,
    );
    await this.participationRepository.saveScheduleLastTold({
      churchId,
      ministryId,
      cycleId,
      volunteerId,
      assignments: told ? [...kept, told] : kept,
      tx,
    });
  }

  async findTold({
    volunteerId,
    assignmentId,
    ...schedule
  }: FindToldInput): Promise<ScheduleAssignmentSnapshot | undefined> {
    const rows =
      await this.participationRepository.listScheduleLastTold(schedule);
    return rows
      .find((row) => row.volunteerId === volunteerId)
      ?.assignments.find((told) => told.assignmentId === assignmentId);
  }
}
