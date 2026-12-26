import { randomUUID } from 'node:crypto';
import { isInstant, parseCalendarDay, parseInstant } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { inboxKinds } from '@/main/di/notification-kinds';
import { memberNotificationSchemas } from '@/modules/core/api/dtos/member-notification.dto';
import { volunteerDashboardSchemas } from '@/modules/core/api/dtos/volunteer.dto';
import { Notification } from '@/modules/core/domain/entities/notification';

const { volunteerMapper } = volunteerDashboardSchemas({
  memberNotifications: memberNotificationSchemas({ inboxKinds }),
});

describe('volunteerMapper', () => {
  describe('dashboardToResponse', () => {
    it('passes through a dashboard with defaultMinistryId present', () => {
      const dashboard = {
        nextAssignment: null,
        upcomingAssignments: [],
        unreadNotificationCount: 2,
        notificationPreview: [],
        defaultMinistryId: 'm1',
        ministryOptions: [],
        servingHistory: [
          {
            month: parseCalendarDay({ value: '2026-05-01' }),
            served: 2,
            shifts: [],
          },
        ],
        scheduledByMonth: [],
      };

      const response = volunteerMapper.dashboardToResponse(dashboard);

      expect(response).toEqual(dashboard);
    });

    it('passes through a dashboard with defaultMinistryId absent', () => {
      const dashboard = {
        nextAssignment: null,
        upcomingAssignments: [],
        unreadNotificationCount: 0,
        notificationPreview: [],
        ministryOptions: [],
        servingHistory: [],
        scheduledByMonth: [],
      };

      const response = volunteerMapper.dashboardToResponse(dashboard);

      expect(response.defaultMinistryId).toBeUndefined();
    });

    it('parses a non-empty dashboard, branding every date/time field', () => {
      const dashboard = {
        nextAssignment: null,
        upcomingAssignments: [
          {
            assignmentId: 'assignment-1',
            eventTimeBlockId: 'event-time-block-1',
            shiftId: 'shift-1',
            participationId: 'participation-1',
            roleId: 'role-1',
            roleName: 'Vocalist',
            sectorName: 'Music',
            startTime: '2026-05-15T09:00:00.000Z',
            endTime: '2026-05-15T10:00:00.000Z',
            arrivalTime: null,
            status: 'pending' as const,
            timingState: 'upcoming' as const,
            swapRequested: false,
            replacing: false,
            eventId: 'event-1',
            eventTitle: 'Sunday Service',
            ministryId: 'ministry-1',
            ministryName: 'Worship',
          },
        ],
        unreadNotificationCount: 1,
        notificationPreview: [
          new Notification({
            props: {
              recipientId: 'user-1',
              scopeId: 'church-1',
              sourceOutboxId: randomUUID(),
              kind: 'ministry_invitation',
              data: {
                ministryInvitationId: randomUUID(),
                ministryId: randomUUID(),
                ministryName: 'Worship',
                churchName: 'Igreja Graça',
                churchLogoUrl: null,
                churchAccent: null,
                churchTimezone: 'America/Sao_Paulo',
                inviterName: 'Lídia',
                ministryAccessLevel: 'volunteer',
                roleNames: ['Recepção'],
                expiresAt: parseInstant({ value: '2026-12-20T13:00:00.000Z' }),
              },
              readAt: parseInstant({ value: '2026-05-14T00:00:00.000Z' }),
            },
            id: randomUUID(),
            createdAt: new Date('2026-05-13T00:00:00.000Z'),
          }),
        ],
        ministryOptions: [],
        servingHistory: [],
        scheduledByMonth: [],
      };

      const response = volunteerMapper.dashboardToResponse(dashboard);

      const assignment = response.upcomingAssignments[0];
      const notification = response.notificationPreview[0];
      if (!assignment || !notification) {
        throw new Error('expected every mapped section to be populated');
      }
      expect(isInstant({ value: assignment.startTime })).toBe(true);
      expect(isInstant({ value: assignment.endTime })).toBe(true);
      expect(isInstant({ value: notification.readAt ?? '' })).toBe(true);
      expect(isInstant({ value: notification.createdAt })).toBe(true);
    });
  });
});
