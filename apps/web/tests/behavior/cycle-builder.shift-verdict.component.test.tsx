import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CycleBuilder } from '@/features/scheduling/components/builder/cycle-builder';
import type { CycleBuilderData } from '@/features/scheduling/hooks/use-cycle-builder.types';
import { renderWithProviders } from '@/tests/setup/render';
import { adminApi } from '@/utils/api-instances';

// A leader who may change everything; the locked and past boards are their own tests.
vi.mock('@/features/scheduling/hooks/use-board-access', () => ({
  useBoardAccess: () => ({
    changesSchedule: true,
    changesAvailability: true,
    resolvesSwaps: true,
  }),
}));

interface ShiftCase {
  name: string;
  startTime?: string;
  eventStatus?: string;
  cancelled?: boolean;
  peopleNeeded?: number;
  roleHolders?: boolean;
}

interface Expected {
  add: boolean;
  editAssignment: boolean;
  dropTarget: boolean;
  startedNotice: boolean;
  noHolderNotice: boolean;
  struckCount: boolean;
  railAssign: boolean;
  proposalPick: boolean;
  /** Whether Publicar is offered; its dialog reads the server's count. */
  publish: boolean;
}

const STARTED = '2026-08-01T09:00:00.000Z';

beforeEach(() => {
  overwriteGetLocale(() => 'en');
  setTestClock({
    instant: parseInstant({ value: '2026-08-01T12:00:00.000Z' }),
  });
});

afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
});

const assignment = {
  id: 'assignment-1',
  churchId: 'church-1',
  eventTimeBlockId: 'block-1',
  participationId: 'participation-1',
  shiftId: 'shift-1',
  volunteerId: 'grace',
  roleId: 'role-1',
  shiftRequirementId: 'requirement-1',
  status: 'pending',
  assignedAt: '2026-07-01T10:00:00.000Z',
  lateMark: false,
  volunteerName: 'Grace Hopper',
} as const;

function boardData({
  startTime = '2026-08-02T09:00:00.000Z',
  eventStatus = 'scheduled',
  cancelled = false,
  peopleNeeded = 2,
  roleHolders = true,
}: ShiftCase): CycleBuilderData {
  const endTime = '2026-08-02T11:00:00.000Z';
  const counts = { peopleNeeded, assignedCount: 1 };
  const eligibleVolunteers = ['Grace Hopper', 'Ada Lovelace'].map((name) => ({
    volunteerId: name.split(' ')[0].toLowerCase(),
    volunteerName: name,
    answerState: 'available' as const,
    conflict: null,
    qualifiedRoleIds: roleHolders ? ['role-1'] : [],
    ministryAccessLevel: 'volunteer' as const,
  }));
  return {
    assignments: [assignment],
    roles: [{ id: 'role-1', name: 'Greeter' }],
    events: [
      {
        ...counts,
        participationId: 'participation-1',
        state: 'assigning',
        eventId: 'event-1',
        title: 'Sunday Gathering',
        start: startTime,
        end: endTime,
        status: eventStatus,
        fillRatio: 0,
        eventTimeBlockCount: 1,
        eventTimeBlocks: [
          {
            ...counts,
            eventTimeBlockId: 'block-1',
            label: 'Morning service',
            startTime,
            endTime,
            cancelled,
            included: true,
            shiftCount: 1,
            shifts: [
              {
                ...counts,
                shiftId: 'shift-1',
                label: 'Morning service',
                eventTimeBlockId: 'block-1',
                startTime,
                endTime,
                cancelled,
                requirements: [
                  {
                    id: 'requirement-1',
                    roleId: 'role-1',
                    sectorName: 'Main',
                    peopleNeeded,
                  },
                ],
                assignments: [assignment],
                eligibleVolunteerCount: 2,
                eligibleVolunteers,
              },
            ],
          },
        ],
      },
    ],
  };
}

function renderBuilder(data: CycleBuilderData) {
  const mutation = { isPending: false, mutateAsync: vi.fn() };
  renderWithProviders(
    <CycleBuilder
      data={data}
      selectedDates={[]}
      onSelectedDatesChange={vi.fn()}
      publishAction={
        <button type="button">
          {m.builder_ui_publish({}, { locale: 'en' })}
        </button>
      }
      cycleId="cycle-1"
      ministryId="ministry-1"
      cycleStartDate="2026-08-01"
      cycleEndDate="2026-08-31"
      createAssignment={mutation}
      deleteAssignment={mutation}
      reassignAssignment={mutation}
      moveAssignment={mutation}
    />,
  );
}

/** The same Shift twice: one already started, one still to come. */
function startedAndUpcomingData(): CycleBuilderData {
  const data = boardData({ name: 'started Shift', startTime: STARTED });
  const upcoming = boardData({ name: 'upcoming Shift' }).events[0];
  const [event] = data.events;
  if (!event || !upcoming) throw new Error('missing Event');
  const [block] = upcoming.eventTimeBlocks;
  const [shift] = block?.shifts ?? [];
  if (!shift) throw new Error('missing Shift');
  const later = {
    ...shift,
    shiftId: 'shift-2',
    eventTimeBlockId: 'block-2',
    assignments: [],
    assignedCount: 0,
    requirements: shift.requirements.map((requirement) => ({
      ...requirement,
      id: 'requirement-2',
    })),
  };
  event.eventTimeBlocks.push({
    ...block,
    eventTimeBlockId: 'block-2',
    shifts: [later],
  });
  return data;
}

const open: Expected = {
  add: true,
  editAssignment: true,
  dropTarget: true,
  startedNotice: false,
  noHolderNotice: false,
  struckCount: false,
  railAssign: true,
  proposalPick: true,
  publish: true,
};
const closed: Expected = {
  ...open,
  add: false,
  editAssignment: false,
  dropTarget: false,
  railAssign: false,
};
const cancelledBlock: Expected = {
  ...closed,
  struckCount: true,
  proposalPick: false,
};

const cases: [ShiftCase, Expected][] = [
  [{ name: 'normal Shift' }, open],
  [{ name: 'cancelled block', cancelled: true }, cancelledBlock],
  [
    { name: 'cancelled Event', cancelled: true, eventStatus: 'cancelled' },
    { ...cancelledBlock, publish: false },
  ],
  [
    // The server never proposes a started Shift; the preview shows what it is sent.
    { name: 'started Shift', startTime: STARTED },
    {
      ...closed,
      startedNotice: true,
    },
  ],
  [
    { name: 'full requirement', peopleNeeded: 1 },
    {
      ...open,
      add: false,
      dropTarget: false,
      railAssign: false,
    },
  ],
  [
    { name: 'Shift with no role holder', roleHolders: false },
    { ...open, noHolderNotice: true, railAssign: false },
  ],
];

describe.each(cases)('Schedule builder: $name', (shiftCase, expected) => {
  it('allows this in the cell', () => {
    renderBuilder(boardData(shiftCase));
    const cell = screen.getByTestId('cycle-requirement-requirement-1');
    const inCell = within(cell);
    expect(
      Boolean(inCell.queryByRole('button', { name: m.builder_ui_add() })),
    ).toBe(expected.add);
    expect(inCell.getByText('Grace Hopper')).toBeInTheDocument();
    expect(
      Boolean(inCell.queryByRole('button', { name: /Grace Hopper/ })),
    ).toBe(expected.editAssignment);
    expect(cell.getAttribute('data-drop-target')).toBe(
      expected.dropTarget ? 'append' : null,
    );
    expect(Boolean(inCell.queryByText(/started at .* and is read-only/))).toBe(
      expected.startedNotice,
    );
    expect(
      Boolean(
        inCell.queryByText(m.builder_no_role_holders({ role: 'Greeter' })),
      ),
    ).toBe(expected.noHolderNotice);
    const count = inCell.getByText(`1/${shiftCase.peopleNeeded ?? 2}`);
    expect(count.classList.contains('line-through')).toBe(expected.struckCount);
  });

  it('allows this from the side rail', async () => {
    renderBuilder(boardData(shiftCase));
    // A board where no Shift takes changes lists no Volunteers (ticket #1988).
    if (shiftCase.cancelled || shiftCase.startTime === STARTED) {
      expect(screen.queryByTestId('volunteer-pool')).not.toBeInTheDocument();
      return;
    }
    await userEvent.click(
      screen.getByTestId('cycle-requirement-focus-requirement-1'),
    );
    const rail = within(screen.getByTestId('volunteer-pool'));
    expect(
      Boolean(
        rail.queryByRole('button', {
          name: m.builder_ui_pick_me_person({ name: 'Ada Lovelace' }),
          hidden: true,
        }),
      ),
    ).toBe(expected.railAssign);
  });

  it('shows this in the proposal preview', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue({
      additions: [
        {
          volunteerId: 'ada',
          volunteerName: 'Ada Lovelace',
          shiftRequirementId: 'requirement-1',
          shiftId: 'shift-1',
          reason: {
            eligibleShiftCount: 1,
            needCandidateCount: 2,
            decidedBy: 'fewest_cycle_assignments',
          },
        },
      ],
      gaps: [],
      excludedUnconfirmedCount: 0,
      emptyReason: null,
      reviewToken: 'token',
    });
    renderBuilder(boardData(shiftCase));
    // A cancelled Event offers no proposal at all.
    if (shiftCase.eventStatus === 'cancelled') {
      expect(
        screen.getByRole('button', { name: m.builder_proposal_open() }),
      ).toHaveAttribute('aria-disabled', 'true');
      return;
    }
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryAllByText('Ada Lovelace').length > 0).toBe(
      expected.proposalPick,
    );
  });

  it('offers Publicar like this', () => {
    renderBuilder(boardData(shiftCase));
    const publish = screen.queryByRole('button', {
      name: m.builder_ui_publish(),
    });
    if (expected.publish) expect(publish).toBeInTheDocument();
    else expect(publish).not.toBeInTheDocument();
  });
});

describe('Empty places on a started Shift', () => {
  it('keeps the started Shift in the Vagas meter', () => {
    renderBuilder(startedAndUpcomingData());
    // Both Shifts ask for 2; only the started one holds an Assignment.
    const meter = screen.getByTestId('cycle-builder-progress');
    expect(meter).toHaveTextContent('1/4');
    expect(within(meter).getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      m.builder_header_filled({ filled: 1, needed: 4 }),
    );
  });
});
