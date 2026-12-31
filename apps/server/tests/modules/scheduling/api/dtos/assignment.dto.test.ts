import { isInstant, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import {
  assignmentAuditResponseSchema,
  assignmentMapper,
  assignmentResponseSchema,
} from '@/modules/scheduling/api/dtos/assignment.dto';
import { Assignment } from '@/modules/scheduling/domain/entities/assignment';
import { AssignmentAudit } from '@/modules/scheduling/domain/entities/assignment-audit';

describe('assignmentMapper', () => {
  describe('toResponse', () => {
    it('maps an assignment with all optional fields present', () => {
      const assignedAt = parseInstant({ value: '2026-01-01T00:00:00.000Z' });
      const assignment = new Assignment({
        props: {
          churchId: 'c1',
          eventTimeBlockId: 's1',
          participationId: 'p1',
          shiftId: 'sh1',
          volunteerId: 'v1',
          roleId: 'r1',
          shiftRequirementId: '00000000-0000-4000-8000-000000000021' as never,
          status: 'pending',
          reason: 'because',
          assignedAt,
          assignedBy: 'u1',
        },
        id: 'a1',
      });

      const response = assignmentMapper.toResponse(assignment);

      expect(response).toEqual({
        id: 'a1',
        churchId: 'c1',
        eventTimeBlockId: 's1',
        participationId: 'p1',
        shiftId: 'sh1',
        shiftRequirementId: '00000000-0000-4000-8000-000000000021',
        volunteerId: 'v1',
        roleId: 'r1',
        status: 'pending',
        reason: 'because',
        assignedAt,
        assignedBy: 'u1',
      });
      expect(() => assignmentResponseSchema.parse(response)).not.toThrow();
      expect(isInstant({ value: response.assignedAt })).toBe(true);
    });

    it('maps an assignment with optional fields absent', () => {
      const assignment = new Assignment({
        props: {
          churchId: 'c1',
          eventTimeBlockId: 's1',
          volunteerId: 'v1',
          roleId: 'r1',
          shiftRequirementId: '00000000-0000-4000-8000-000000000021' as never,
        },
        id: 'a1',
      });

      const response = assignmentMapper.toResponse(assignment);

      expect(response.participationId).toBeUndefined();
      expect(response.shiftId).toBeUndefined();
      expect(response.reason).toBeUndefined();
      expect(response.assignedBy).toBeUndefined();
      expect(response.status).toBe('draft');
    });
  });

  describe('auditToResponse', () => {
    it('maps an audit with reason present', () => {
      const timestamp = parseInstant({ value: '2026-02-01T00:00:00.000Z' });
      const audit = new AssignmentAudit({
        props: {
          churchId: 'c1',
          assignmentId: 'a1',
          actorId: 'u1',
          action: 'created',
          reason: 'setup',
          occurredAt: timestamp,
        },
        id: 'aud1',
      });

      const response = assignmentMapper.auditToResponse(audit);

      expect(response).toEqual({
        id: 'aud1',
        assignmentId: 'a1',
        actorId: 'u1',
        action: 'created',
        reason: 'setup',
        timestamp,
      });
      expect(() => assignmentAuditResponseSchema.parse(response)).not.toThrow();
      expect(isInstant({ value: response.timestamp })).toBe(true);
    });

    it('maps an audit with reason absent', () => {
      const audit = new AssignmentAudit({
        props: {
          churchId: 'c1',
          assignmentId: 'a1',
          actorId: 'u1',
          action: 'status_change',
        },
        id: 'aud2',
      });

      const response = assignmentMapper.auditToResponse(audit);

      expect(response.reason).toBeUndefined();
      expect(response.action).toBe('status_change');
    });
  });

  describe('auditListToResponse', () => {
    it('maps a list of audits', () => {
      const audit1 = new AssignmentAudit({
        props: {
          churchId: 'c1',
          assignmentId: 'a1',
          actorId: 'u1',
          action: 'created',
        },
        id: 'aud1',
      });
      const audit2 = new AssignmentAudit({
        props: {
          churchId: 'c1',
          assignmentId: 'a1',
          actorId: 'u1',
          action: 'deleted',
          reason: 'removed',
        },
        id: 'aud2',
      });

      const response = assignmentMapper.auditListToResponse([audit1, audit2]);

      expect(response.items).toHaveLength(2);
      expect(response.items[0]?.id).toBe('aud1');
      expect(response.items[1]?.reason).toBe('removed');
    });

    it('maps an empty list', () => {
      const response = assignmentMapper.auditListToResponse([]);

      expect(response.items).toEqual([]);
    });
  });
});
