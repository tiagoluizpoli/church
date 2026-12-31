import { describe, expect, it, vi } from 'vitest';
import { DbVolunteerHomeManager } from '@/modules/core/application/db-volunteer-home-manager';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { VolunteerId } from '@/modules/core/domain/branded-ids/volunteer-id';
import type { IVolunteerHomeAnswer } from '@/modules/core/domain/contracts/application/volunteer-home-answer';
import type { DashboardUpcomingAssignment } from '@/modules/core/domain/contracts/application/volunteer-home-manager';

const CHURCH_ID = ChurchId.from('00000000-0000-4000-8000-000000000001');
const USER_ID = UserId.from('volunteer-user');
const VOLUNTEER_ID = VolunteerId.from('00000000-0000-4000-8000-000000000003');
const LOUVOR = MinistryId.from('00000000-0000-4000-8000-00000000000a');
const KIDS = MinistryId.from('00000000-0000-4000-8000-00000000000b');
const MEDIA = MinistryId.from('00000000-0000-4000-8000-00000000000c');

const kidsShift = {
  assignmentId: 'assignment-1',
  ministryId: KIDS as string,
  ministryName: 'Kids',
} as DashboardUpcomingAssignment;

const schedulingPart = {
  nextAssignment: kidsShift,
  upcomingAssignments: [kidsShift],
  servingHistory: [{ month: '2026-12-01', served: 1, shifts: [] }] as never,
  scheduledByMonth: [{ month: '2026-12-01', shifts: [] }] as never,
};

function harness(part: Awaited<ReturnType<IVolunteerHomeAnswer['answer']>>) {
  const answer = {
    module: 'scheduling',
    answer: vi.fn().mockResolvedValue(part),
  } satisfies IVolunteerHomeAnswer;
  const preview = [{ id: 'notice-1' }];
  const manager = new DbVolunteerHomeManager({
    volunteerRepo: {
      listMemberMinistryIds: vi.fn().mockResolvedValue([KIDS, LOUVOR]),
    } as never,
    ministryRepo: {
      listByChurch: vi.fn().mockResolvedValue([
        { id: LOUVOR, name: 'Louvor' },
        { id: MEDIA, name: 'Mídia' },
        { id: KIDS, name: 'Kids' },
      ]),
    } as never,
    notificationRepo: {
      countUnread: vi.fn().mockResolvedValue(4),
      list: vi.fn().mockResolvedValue({ items: [{ id: 'stored' }] }),
    } as never,
    notificationKinds: { rewordInboxPage: vi.fn().mockResolvedValue(preview) },
    homeAnswers: [answer],
  });
  return { manager, answer, preview };
}

const caller = {
  userId: USER_ID,
  volunteerId: VOLUNTEER_ID,
  churchId: CHURCH_ID,
};
const input = { ...caller, modulesOn: ['scheduling'] };

describe("Core's Home manager with a Home answer", () => {
  it("passes the answer's fields through beside Core's own", async () => {
    const { manager, answer, preview } = harness(schedulingPart);

    const dashboard = await manager.getDashboard(input);

    expect(dashboard).toEqual({
      ...schedulingPart,
      unreadNotificationCount: 4,
      notificationPreview: preview,
      ministryOptions: [
        { id: LOUVOR, name: 'Louvor' },
        { id: KIDS, name: 'Kids' },
      ],
      defaultMinistryId: KIDS,
    });
    expect(answer.answer).toHaveBeenCalledWith({
      ...caller,
      ministries: [
        { id: LOUVOR, name: 'Louvor' },
        { id: KIDS, name: 'Kids' },
      ],
    });
  });

  it('defaults to the first Ministry option without an upcoming Assignment', async () => {
    const { manager } = harness({
      ...schedulingPart,
      nextAssignment: null,
      upcomingAssignments: [],
    });

    const dashboard = await manager.getDashboard(input);

    expect(dashboard.defaultMinistryId).toBe(LOUVOR);
  });

  const empty = {
    nextAssignment: null,
    upcomingAssignments: [],
    servingHistory: [],
    scheduledByMonth: [],
    defaultMinistryId: LOUVOR,
  };

  it('reads empty Scheduling fields when no Module answers', async () => {
    const { manager } = harness({});

    const dashboard = await manager.getDashboard(input);

    expect(dashboard).toMatchObject(empty);
  });

  it("never asks a Module that is off, and keeps Core's own fields", async () => {
    const { manager, answer, preview } = harness(schedulingPart);

    const dashboard = await manager.getDashboard({ ...caller, modulesOn: [] });

    expect(answer.answer).not.toHaveBeenCalled();
    expect(dashboard).toEqual({
      ...empty,
      unreadNotificationCount: 4,
      notificationPreview: preview,
      ministryOptions: [
        { id: LOUVOR, name: 'Louvor' },
        { id: KIDS, name: 'Kids' },
      ],
    });
  });
});
