import { m } from '@church/i18n/messages';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StaffingMeter } from '@/features/scheduling/components/builder/cycle-builder-work-bar';
import { useCycleBuilder } from '@/features/scheduling/hooks/use-cycle-builder';
import { summarizeCycleStaffing } from '@/features/scheduling/utils/builder/cycle-builder-staffing.utils';
import type {
  GetCycleBuilderData200,
  GetCycleBuilderData200EventsItemEventTimeBlocksItemShiftsItemAssignmentsItem,
} from '@/infrastructure/api/churchAPI.schemas';

const adminApiMock = vi.hoisted(() => ({
  getCycleBuilderData: vi.fn(),
  createParticipationAssignment: vi.fn(),
  deleteParticipationAssignment: vi.fn(),
  reassignParticipationAssignment: vi.fn(),
}));

vi.mock('@/utils/api-instances', () => ({ adminApi: adminApiMock }));

type RawAssignment =
  GetCycleBuilderData200EventsItemEventTimeBlocksItemShiftsItemAssignmentsItem;

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

function defer<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  let reject: (error: Error) => void = () => {};
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const ANA_ASSIGNMENT: RawAssignment = {
  id: 'assignment-1',
  churchId: 'church-1',
  eventTimeBlockId: 'event-time-block-1',
  participationId: 'participation-1',
  shiftId: 'shift-1',
  volunteerId: 'ana',
  roleId: 'role-1',
  shiftRequirementId: 'requirement-1',
  status: 'pending',
  assignedAt: '2026-07-01T10:00:00.000Z',
  lateMark: false,
};

function makeCycleBuilderData(): GetCycleBuilderData200 {
  return {
    affectedVolunteerCount: 0,
    cycle: {
      id: 'cycle-1',
      name: 'August',
      startDate: '2026-08-01',
      endDate: '2026-08-31',
    },
    roles: [{ id: 'role-1', name: 'Sound' }],
    volunteers: [
      {
        volunteerId: 'ana',
        volunteerName: 'Ana',
        qualifiedRoleIds: ['role-1'],
        ministryAccessLevel: 'volunteer',
        photoUrl: 'https://storage.test/ana.webp',
      },
      {
        volunteerId: 'bruno',
        volunteerName: 'Bruno',
        qualifiedRoleIds: ['role-1'],
        ministryAccessLevel: 'leader',
        photoUrl: null,
      },
    ],
    events: [
      {
        participation: {
          id: 'participation-1',
          churchId: 'church-1',
          eventId: 'event-1',
          ministryId: 'ministry-1',
          state: 'assigning',
        },
        event: {
          id: 'event-1',
          churchId: 'church-1',
          cycleId: 'cycle-1',
          title: 'Sunday service',
          start: '2026-07-05T09:00:00.000Z',
          end: '2026-07-05T11:00:00.000Z',
          status: 'scheduled',
          createdAt: '2026-07-01T09:00:00.000Z',
          updatedAt: '2026-07-01T09:00:00.000Z',
        },
        eventTimeBlocks: [
          {
            eventTimeBlock: {
              id: 'event-time-block-1',
              churchId: 'church-1',
              eventId: 'event-1',
              startTime: '2026-07-05T09:00:00.000Z',
              endTime: '2026-07-05T11:00:00.000Z',
              isPublic: false,
              place: null,
              placeAddressId: null,
              status: 'active',
              requirements: [],
            },
            included: true,
            cancelled: false,
            shifts: [
              {
                shift: {
                  id: 'shift-1',
                  participationId: 'participation-1',
                  eventTimeBlockId: 'event-time-block-1',
                  startTime: '2026-07-05T09:00:00.000Z',
                  endTime: '2026-07-05T11:00:00.000Z',
                },
                requirements: [
                  {
                    id: 'requirement-1',
                    shiftId: 'shift-1',
                    participationId: 'participation-1',
                    sectorName: 'Sector 1',
                    sectorId: 'sector-1',
                    roleId: 'role-1',
                    peopleNeeded: 2,
                  },
                ],
                assignments: [ANA_ASSIGNMENT],
                eligibleVolunteers: [
                  {
                    volunteerId: 'ana',
                    answerState: 'available',
                    conflict: null,
                  },
                  {
                    volunteerId: 'bruno',
                    answerState: 'available',
                    conflict: null,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

interface WrapperProps {
  children: ReactNode;
}

function renderCycleBuilder() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: WrapperProps) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => useCycleBuilder({ cycleId: 'cycle-1', ministryId: 'ministry-1' }),
    { wrapper },
  );
}

function assignedVolunteerIds(
  assignments: { volunteerId: string | null }[],
): (string | null)[] {
  return assignments.map((assignment) => assignment.volunteerId).sort();
}

beforeEach(() => {
  vi.clearAllMocks();
  adminApiMock.getCycleBuilderData.mockResolvedValue(makeCycleBuilderData());
});

function StaffingBoard() {
  const { data, createAssignment } = useCycleBuilder({
    cycleId: 'cycle-1',
    ministryId: 'ministry-1',
  });
  if (!data) return null;
  const staffing = summarizeCycleStaffing({ data });
  return (
    <>
      <StaffingMeter staffing={staffing} />
      <button
        type="button"
        onClick={() =>
          void createAssignment.mutateAsync({
            shiftId: 'shift-1',
            body: { volunteerId: 'bruno', shiftRequirementId: 'requirement-1' },
          })
        }
      >
        Assign Bruno
      </button>
    </>
  );
}

describe('useCycleBuilder read model', () => {
  it("joins each Shift's eligible rows with the board's Volunteer table", async () => {
    const data = makeCycleBuilderData();
    const shift = data.events[0]?.eventTimeBlocks[0]?.shifts[0];
    if (!shift) throw new Error('fixture has no shift');
    shift.eligibleVolunteers[1] = {
      volunteerId: 'bruno',
      answerState: 'unavailable',
      conflict: null,
      lastServedAt: '2026-06-28T09:00:00.000Z',
    };
    adminApiMock.getCycleBuilderData.mockResolvedValue(data);
    const { result } = renderCycleBuilder();

    await waitFor(() => expect(result.current.data).toBeDefined());

    const mapped =
      result.current.data?.events[0]?.eventTimeBlocks[0]?.shifts[0];
    expect(mapped?.eligibleVolunteers).toEqual([
      {
        volunteerId: 'ana',
        volunteerName: 'Ana',
        answerState: 'available',
        conflict: null,
        qualifiedRoleIds: ['role-1'],
        ministryAccessLevel: 'volunteer',
        photoUrl: 'https://storage.test/ana.webp',
      },
      {
        volunteerId: 'bruno',
        volunteerName: 'Bruno',
        answerState: 'unavailable',
        conflict: null,
        lastServedAt: '2026-06-28T09:00:00.000Z',
        qualifiedRoleIds: ['role-1'],
        ministryAccessLevel: 'leader',
        photoUrl: null,
      },
    ]);
    expect(mapped?.eligibleVolunteerCount).toBe(2);
    expect(mapped?.assignments[0]).toMatchObject({
      volunteerName: 'Ana',
      membership: { ministryAccessLevel: 'volunteer' },
    });
  });
});

describe('useCycleBuilder optimistic assignments', () => {
  it('updates the Vagas meter as soon as an Assignment is made', async () => {
    const pending = defer<unknown>();
    adminApiMock.createParticipationAssignment.mockReturnValue(pending.promise);
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <StaffingBoard />
      </QueryClientProvider>,
    );
    const meter = await screen.findByRole('progressbar', {
      name: m.builder_meter_places(),
    });
    expect(meter).toHaveAttribute(
      'aria-valuetext',
      m.builder_header_filled({ filled: 1, needed: 2 }),
    );
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '1/2',
    );
    screen.getByRole('button', { name: 'Assign Bruno' }).click();
    await waitFor(() =>
      expect(meter).toHaveAttribute(
        'aria-valuetext',
        m.builder_header_filled({ filled: 2, needed: 2 }),
      ),
    );
    expect(screen.getByTestId('cycle-builder-progress')).toHaveTextContent(
      '2/2',
    );
    pending.resolve({});
  });

  it('reports half coverage when two active Assignments fill only one of two Sector needs', async () => {
    const data = makeCycleBuilderData();
    const shift = data.events[0]?.eventTimeBlocks[0]?.shifts[0];
    const first = shift?.requirements[0];
    if (!shift || !first) throw new Error('Missing Shift fixture');
    shift.requirements = [
      { ...first, peopleNeeded: 1 },
      {
        ...first,
        id: 'requirement-2',
        sectorId: 'sector-2',
        sectorName: 'Other Door',
        peopleNeeded: 1,
      },
    ];
    shift.assignments = [
      ANA_ASSIGNMENT,
      { ...ANA_ASSIGNMENT, id: 'assignment-2', volunteerId: 'bruno' },
      {
        ...ANA_ASSIGNMENT,
        id: 'assignment-3',
        volunteerId: 'withdrawn',
        shiftRequirementId: 'requirement-2',
        status: 'cancelled',
      },
      {
        ...ANA_ASSIGNMENT,
        id: 'assignment-4',
        volunteerId: 'cancelled',
        shiftRequirementId: 'requirement-2',
        status: 'cancelled',
      },
    ];
    adminApiMock.getCycleBuilderData.mockResolvedValue(data);
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(result.current.data?.events[0]).toMatchObject({
      assignedCount: 2,
      peopleNeeded: 2,
      fillRatio: 0.5,
    });
  });

  it.each([
    ['time block', 'eventTimeBlock'],
    ['Event', 'event'],
  ] as const)('marks a cancelled %s read-only and drops it from the Event totals', async (_, scope) => {
    const data = makeCycleBuilderData();
    const item = data.events[0];
    const block = item?.eventTimeBlocks[0];
    if (!item || !block) throw new Error('Missing Event fixture');
    if (scope === 'event') item.event.status = 'cancelled';
    else block.eventTimeBlock.status = 'cancelled';
    // The server flags a block cancelled by either (#1123).
    block.cancelled = true;
    adminApiMock.getCycleBuilderData.mockResolvedValue(data);
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());
    const event = result.current.data?.events[0];
    expect(event).toMatchObject({
      assignedCount: 0,
      peopleNeeded: 0,
      fillRatio: 0,
      eventTimeBlockCount: 0,
    });
    expect(event?.eventTimeBlocks[0]?.cancelled).toBe(true);
    expect(event?.eventTimeBlocks[0]?.shifts[0]?.cancelled).toBe(true);
    // The Assignment already on it stays visible.
    expect(
      assignedVolunteerIds(
        event?.eventTimeBlocks[0]?.shifts[0]?.assignments ?? [],
      ),
    ).toEqual(['ana']);
  });

  it('shows a created assignment before the server answers', async () => {
    const pendingCreate = defer<unknown>();
    adminApiMock.createParticipationAssignment.mockReturnValue(
      pendingCreate.promise,
    );
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());

    void result.current.createAssignment.mutateAsync({
      shiftId: 'shift-1',
      body: { volunteerId: 'bruno', shiftRequirementId: 'requirement-1' },
    });

    await waitFor(() =>
      expect(
        assignedVolunteerIds(result.current.data?.assignments ?? []),
      ).toEqual(['ana', 'bruno']),
    );
    // The counts the board renders come from the same cache write.
    expect(result.current.data?.events[0].assignedCount).toBe(2);
    // Names resolve from the shift's eligible list, so the card is not blank.
    expect(
      result.current.data?.assignments.find(
        (assignment) => assignment.volunteerId === 'bruno',
      )?.volunteerName,
    ).toBe('Bruno');

    pendingCreate.resolve({});
  });

  it('rolls the created assignment back when the server rejects it', async () => {
    const pendingCreate = defer<unknown>();
    adminApiMock.createParticipationAssignment.mockReturnValue(
      pendingCreate.promise,
    );
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());

    const mutation = result.current.createAssignment.mutateAsync({
      shiftId: 'shift-1',
      body: { volunteerId: 'bruno', shiftRequirementId: 'requirement-1' },
    });
    await waitFor(() =>
      expect(result.current.data?.assignments).toHaveLength(2),
    );

    pendingCreate.reject(new Error('Volunteer is not qualified'));
    await expect(mutation).rejects.toThrow('Volunteer is not qualified');

    await waitFor(() =>
      expect(
        assignedVolunteerIds(result.current.data?.assignments ?? []),
      ).toEqual(['ana']),
    );
  });

  it('drops a removed assignment before the server answers', async () => {
    const pendingDelete = defer<unknown>();
    adminApiMock.deleteParticipationAssignment.mockReturnValue(
      pendingDelete.promise,
    );
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());

    void result.current.deleteAssignment.mutateAsync('assignment-1');

    await waitFor(() =>
      expect(result.current.data?.assignments).toHaveLength(0),
    );

    pendingDelete.resolve({});
  });

  it('swaps the volunteer of a reassigned assignment before the server answers', async () => {
    const pendingReassign = defer<unknown>();
    adminApiMock.reassignParticipationAssignment.mockReturnValue(
      pendingReassign.promise,
    );
    const { result } = renderCycleBuilder();
    await waitFor(() => expect(result.current.data).toBeDefined());

    void result.current.reassignAssignment.mutateAsync({
      assignmentId: 'assignment-1',
      body: { volunteerId: 'bruno' },
    });

    await waitFor(() =>
      expect(
        assignedVolunteerIds(result.current.data?.assignments ?? []),
      ).toEqual(['bruno']),
    );

    pendingReassign.resolve({});
  });
});
