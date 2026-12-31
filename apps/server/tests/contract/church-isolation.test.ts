// biome-ignore-all format: preserve single-line calls for ts-expect-error targeting
// biome-ignore-all lint/suspicious/noExplicitAny: needed for type tests

import { describe, it } from 'vitest';
import type { EventId } from '@/modules/core/domain/branded-ids/event-id';
import type { EventTimeBlockId } from '@/modules/core/domain/branded-ids/event-time-block-id';
import type { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import type { RoleId } from '@/modules/core/domain/branded-ids/role-id';
import type { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { EventRepository } from '@/modules/core/domain/contracts/infrastructure/event.repository';
import type { EventTimeBlockRepository } from '@/modules/core/domain/contracts/infrastructure/event-time-block.repository';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer.repository';
import type { AssignmentId } from '@/modules/scheduling/domain/branded-ids/assignment-id';
import type { UnavailableShiftId } from '@/modules/scheduling/domain/branded-ids/unavailable-shift-id';
import type { AssignmentRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment.repository';
import type { AssignmentAuditRepository } from '@/modules/scheduling/domain/contracts/infrastructure/assignment-audit.repository';
import type { MinistrySchedulingSettingsRepository } from '@/modules/scheduling/domain/contracts/infrastructure/ministry-scheduling-settings.repository';
import type { UnavailableShiftRepository } from '@/modules/scheduling/domain/contracts/infrastructure/unavailable-shift.repository';








describe('User Story 3: Church Isolation Type Safety', () => {
  it('should enforce ChurchId as the first parameter on all repository methods', () => {
    // This is a compilation-only type test.
    // If the type safety is breached, removing `@ts-expect-error` will compile without errors.
    // Wrap in a conditional block to avoid runtime calls on the dummy stub.
    if (Date.now() < 0) {
      // 1. MinistryRepository
      const ministryRepo = {} as MinistryRepository;
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      ministryRepo.getById({ churchId: 'plain-string', id: 'ministry-1' as MinistryId });
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      ministryRepo.listByChurch({ churchId: 'plain-string' });
      const settingsRepo = {} as MinistrySchedulingSettingsRepository;
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      settingsRepo.listDirections({ churchId: 'plain-string' });

      // 2. RoleRepository
      const roleRepo = {} as RoleRepository;
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      roleRepo.getById({ churchId: 'plain-string', id: 'role-1' as RoleId });
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      roleRepo.listByMinistry({ churchId: 'plain-string', ministryId: 'ministry-1' as MinistryId });

      // 3. VolunteerRepository
      const volunteerRepo = {} as VolunteerRepository;
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      volunteerRepo.getById({ churchId: 'plain-string', id: 'volunteer-1' as VolunteerId });
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      volunteerRepo.hasRoleQualification({ churchId: 'plain-string', volunteerId: 'volunteer-1' as VolunteerId, ministryId: 'role-1' as RoleId });
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      volunteerRepo.hasMembershipInMinistry({ churchId: 'plain-string', volunteerId: 'volunteer-1' as VolunteerId, ministryId: 'ministry-1' as MinistryId });

      // 4. UnavailableShiftRepository
      const unavailableShiftRepo = {} as UnavailableShiftRepository;
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      unavailableShiftRepo.listByVolunteerInRange('plain-string', 'volunteer-1' as VolunteerId, new Date(), new Date());
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      unavailableShiftRepo.create('plain-string', {} as any);
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      unavailableShiftRepo.update('plain-string', 'availability-1' as UnavailableShiftId, {} as any);
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      unavailableShiftRepo.delete('plain-string', 'availability-1' as UnavailableShiftId);

      // 5. EventRepository
      const eventRepo = {} as EventRepository;
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventRepo.getById({ churchId: 'plain-string', eventId: 'event-1' as EventId });
      // @ts-expect-error - First parameter must be branded ChurchId, not a plain string
      eventRepo.listByMinistryInRange('plain-string', 'ministry-1' as MinistryId, new Date(), new Date());
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventRepo.create({ churchId: 'plain-string', input: {} as any });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventRepo.updateStatus({ churchId: 'plain-string', eventId: 'event-1' as EventId, input: { status: 'published' } });

      // 6. EventTimeBlockRepository
      const eventTimeBlockRepo = {} as EventTimeBlockRepository;
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventTimeBlockRepo.getById({ churchId: 'plain-string', eventTimeBlockId: 'event-time-block-1' as EventTimeBlockId });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventTimeBlockRepo.listByEvent({ churchId: 'plain-string', eventId: 'event-1' as EventId });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventTimeBlockRepo.create({ churchId: 'plain-string', input: {} as any });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      eventTimeBlockRepo.deleteByEvent({ churchId: 'plain-string', eventId: 'event-1' as EventId });

      // 7. AssignmentRepository
      const assignmentRepo = {} as AssignmentRepository;
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      assignmentRepo.getById({ churchId: 'plain-string', assignmentId: 'assignment-1' as AssignmentId });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      assignmentRepo.create({ churchId: 'plain-string', input: {} as any });
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      assignmentRepo.updateStatus({ churchId: 'plain-string', assignmentId: 'assignment-1' as AssignmentId, input: {} as any });

      // 8. AssignmentAuditRepository
      const auditRepo = {} as AssignmentAuditRepository;
      // @ts-expect-error - churchId must be branded ChurchId, not a plain string
      auditRepo.create({ churchId: 'plain-string', input: {} as any });
    }
  });
});