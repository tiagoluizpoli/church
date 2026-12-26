// biome-ignore-all lint/suspicious/noExplicitAny: needed for test mocks

import { NotFoundError } from '@lunalabs/building-blocks';
import type { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type {
  AssignmentRepository,
  AssignmentsByEventInput,
  AssignmentsByEventTimeBlockInput,
  CountAssignmentsByVolunteerInRangeInput,
  CreateAssignmentRepositoryInput,
  FindAssignmentByEventTimeBlockAndVolunteerInput,
  GetAssignmentInput,
  ListAssignmentsByParticipationInput,
  ListAssignmentsByParticipationsInput,
  ListAssignmentsByRangeInput,
  ListAssignmentsByShiftInput,
  ListAssignmentsByVolunteerInRangeInput,
  ListAssignmentsByVolunteersInput,
  ListCancellationScopeAssignmentsInput,
  ListMoveClashCandidatesInput,
  ListMoveScopeAssignmentsInput,
  MoveAssignmentRepositoryInput,
  PublishedAssignment,
  UpdateAssignmentStatusRepositoryInput,
} from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import {
  Assignment,
  isActiveAssignmentStatus,
} from '@/modules/scheduling/domain/entities/assignment';
import type { CancellationScopeAssignment } from '@/modules/scheduling/domain/services/scheduling/event-cancellation-staffing.types';
import type {
  MoveClashCandidate,
  MoveScopeAssignment,
} from '@/modules/scheduling/domain/services/scheduling/event-move-staffing.types';
import { runAssignmentRepositoryContractTests } from '@/tests/modules/scheduling/domain/contracts/infrastructure/assignment.contract-spec';

class MockAssignmentRepository implements AssignmentRepository {
  private assignments = new Map<string, Assignment>();
  private idCounter = 1;

  constructor() {
    const a1 = new Assignment({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventTimeBlockId:
          '77777777-7777-7777-7777-777777777771' as EventTimeBlockId,
        volunteerId: '44444444-4444-4444-4444-444444444441' as VolunteerId,
        roleId: '55555555-5555-5555-5555-555555555551' as RoleId,
        shiftRequirementId: '00000000-0000-0000-0000-000000000021' as never,
        status: 'pending',
      },
      id: '99999999-9999-9999-9999-999999999991' as AssignmentId,
    });
    const a2 = new Assignment({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventTimeBlockId:
          '77777777-7777-7777-7777-777777777771' as EventTimeBlockId,
        volunteerId: '44444444-4444-4444-4444-444444444442' as VolunteerId,
        roleId: '55555555-5555-5555-5555-555555555551' as RoleId,
        shiftRequirementId: '00000000-0000-0000-0000-000000000021' as never,
        status: 'cancelled',
        reason: 'Sick',
      },
      id: '99999999-9999-9999-9999-999999999992' as AssignmentId,
    });
    const a3 = new Assignment({
      props: {
        churchId: '11111111-1111-1111-1111-111111111111' as ChurchId,
        eventTimeBlockId:
          '77777777-7777-7777-7777-777777777772' as EventTimeBlockId,
        volunteerId: '44444444-4444-4444-4444-444444444441' as VolunteerId,
        roleId: '55555555-5555-5555-5555-555555555551' as RoleId,
        shiftRequirementId: '00000000-0000-0000-0000-000000000021' as never,
        status: 'pending',
      },
      id: '99999999-9999-9999-9999-999999999993' as AssignmentId,
    });

    this.assignments.set(a1.id, a1);
    this.assignments.set(a2.id, a2);
    this.assignments.set(a3.id, a3);
  }

  async create({
    churchId,
    input,
  }: CreateAssignmentRepositoryInput): Promise<Assignment> {
    const id = `assignment-gen-${this.idCounter++}` as AssignmentId;
    const a = new Assignment({
      props: {
        churchId,
        eventTimeBlockId:
          input.eventTimeBlockId ??
          ('77777777-7777-7777-7777-777777777771' as EventTimeBlockId),
        participationId: input.participationId,
        shiftId: input.shiftId,
        volunteerId: input.volunteerId,
        roleId: '55555555-5555-5555-5555-555555555551' as RoleId,
        shiftRequirementId: input.shiftRequirementId,
        status: input.status ?? 'draft',
        reason: input.reason,
        assignedBy: input.assignedBy,
      },
      id,
    });
    this.assignments.set(a.id, a);
    return a;
  }

  async move(input: MoveAssignmentRepositoryInput): Promise<Assignment> {
    const current = await this.getById(input);
    const moved = new Assignment({
      id: current.id,
      props: {
        churchId: current.churchId,
        eventTimeBlockId: current.eventTimeBlockId,
        participationId: current.participationId,
        shiftId: current.shiftId,
        volunteerId: current.volunteerId,
        roleId: current.roleId,
        shiftRequirementId: input.shiftRequirementId,
        status: current.status,
        reason: current.reason,
        assignedAt: current.assignedAt,
        assignedBy: current.assignedBy,
      },
    });
    this.assignments.set(moved.id, moved);
    return moved;
  }

  async getById({
    churchId,
    assignmentId: id,
  }: GetAssignmentInput): Promise<Assignment> {
    const a = this.assignments.get(id);
    if (!a || a.churchId !== churchId) {
      throw new NotFoundError('Assignment not found');
    }
    return a;
  }

  async findByEventTimeBlockAndVolunteer({
    churchId,
    eventTimeBlockId,
    volunteerId,
  }: FindAssignmentByEventTimeBlockAndVolunteerInput): Promise<Assignment | null> {
    for (const a of this.assignments.values()) {
      if (
        a.churchId === churchId &&
        a.eventTimeBlockId === eventTimeBlockId &&
        a.volunteerId === volunteerId
      ) {
        return a;
      }
    }
    return null;
  }

  async listByEventTimeBlock({
    churchId,
    eventTimeBlockId,
  }: AssignmentsByEventTimeBlockInput): Promise<Assignment[]> {
    return Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId && a.eventTimeBlockId === eventTimeBlockId,
    );
  }

  async listByEvent({
    churchId,
    eventId,
  }: AssignmentsByEventInput): Promise<Assignment[]> {
    if (eventId === ('66666666-6666-6666-6666-666666666661' as EventId)) {
      return Array.from(this.assignments.values()).filter(
        (a) => a.churchId === churchId,
      );
    }
    return [];
  }

  async listPublishedByVolunteer(): Promise<PublishedAssignment[]> {
    return [];
  }

  async listByParticipation({
    churchId,
    participationId,
  }: ListAssignmentsByParticipationInput): Promise<Assignment[]> {
    return Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId && a.participationId === participationId,
    );
  }

  async listByParticipations({
    churchId,
    participationIds,
    assignments,
  }: ListAssignmentsByParticipationsInput): Promise<Assignment[]> {
    const participationIdSet = new Set(participationIds);
    return Array.from(this.assignments.values()).filter(
      (a) =>
        a.churchId === churchId &&
        a.participationId !== undefined &&
        participationIdSet.has(a.participationId) &&
        (assignments !== 'active' || isActiveAssignmentStatus(a.status)),
    );
  }

  async listByShift({
    churchId,
    shiftId,
  }: ListAssignmentsByShiftInput): Promise<Assignment[]> {
    return Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId && a.shiftId === shiftId,
    );
  }

  async listByVolunteers({
    churchId,
    volunteerIds,
  }: ListAssignmentsByVolunteersInput): Promise<Assignment[]> {
    const volunteerIdSet = new Set(volunteerIds);
    return Array.from(this.assignments.values()).filter(
      // A place a deleted account holds is no Volunteer's.
      (a) =>
        a.churchId === churchId &&
        a.volunteerId !== null &&
        volunteerIdSet.has(a.volunteerId),
    );
  }

  async listByVolunteerInRange({
    churchId,
    volunteerId,
  }: ListAssignmentsByVolunteerInRangeInput): Promise<Assignment[]> {
    // For mock/test range queries, event-time-block-1 has startTime in June 2024
    return Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId && a.volunteerId === volunteerId,
    );
  }

  async listByRange({
    churchId,
  }: ListAssignmentsByRangeInput): Promise<Assignment[]> {
    return Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId,
    );
  }

  async updateStatus({
    churchId,
    assignmentId: id,
    input,
  }: UpdateAssignmentStatusRepositoryInput): Promise<void> {
    const a = await this.getById({ churchId, assignmentId: id });
    const props = (a as any)._props;
    props.status = input.status;
    if (input.reason !== undefined) {
      props.reason = input.reason;
    }
    (a as any)._updatedAt = new Date();
  }

  async countByVolunteerInRange({
    churchId,
    volunteerId,
    statusFilter,
  }: CountAssignmentsByVolunteerInRangeInput): Promise<number> {
    let list = Array.from(this.assignments.values()).filter(
      (a) => a.churchId === churchId && a.volunteerId === volunteerId,
    );
    if (statusFilter) {
      list = list.filter((a) => statusFilter.includes(a.status));
    }
    return list.length;
  }

  async deleteByEvent({ eventId }: AssignmentsByEventInput): Promise<void> {
    if (eventId === ('66666666-6666-6666-6666-666666666661' as EventId)) {
      this.assignments.clear();
    }
  }

  async deleteById({
    churchId,
    assignmentId: id,
  }: GetAssignmentInput): Promise<void> {
    const a = this.assignments.get(id);
    if (a && a.churchId === churchId) {
      this.assignments.delete(id);
    }
  }

  async listMoveScopeAssignments(
    _input: ListMoveScopeAssignmentsInput,
  ): Promise<MoveScopeAssignment[]> {
    return [];
  }

  async listMoveClashCandidates(
    _input: ListMoveClashCandidatesInput,
  ): Promise<MoveClashCandidate[]> {
    return [];
  }

  async listCancellationScopeAssignments(
    _input: ListCancellationScopeAssignmentsInput,
  ): Promise<CancellationScopeAssignment[]> {
    return [];
  }
}

runAssignmentRepositoryContractTests(
  async () => new MockAssignmentRepository(),
  async () => {},
);
