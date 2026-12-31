import type { AppConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  afterEach,
  beforeEach,
  beforeEach as beforeEachLocale,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import * as popover from '@/components/ui/popover';
import * as assignmentChip from '@/features/scheduling/components/builder/assignment/assignment-chip';
import * as picker from '@/features/scheduling/components/builder/assignment/assignment-picker';
import * as cellParts from '@/features/scheduling/components/builder/board/cycle-builder-cell-parts';
import { CycleBuilder } from '@/features/scheduling/components/builder/cycle-builder';
import type { LeaderSwapRequest } from '@/features/scheduling/components/builder/swap-request/swap-request-balloon.types';
import type { CycleBuilderData } from '@/features/scheduling/hooks/use-cycle-builder.types';
import type { CreateAssignmentAnswer } from '@/features/scheduling/hooks/use-cycle-builder-actions.types';
import { dateLabel } from '@/features/scheduling/utils/builder/cycle-builder-date.utils';
import { startsIn } from '@/features/scheduling/volunteers/lib/assignment-day-label';
import { LG_MEDIA_QUERY } from '@/hooks/use-media-query';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderWithProviders } from '@/tests/setup/render';
import { atViewportWidth } from '@/tests/setup/viewport';
import { adminApi } from '@/utils/api-instances';
import * as volunteerInitials from '@/utils/format-volunteer-initials';

beforeEachLocale(() => overwriteGetLocale(() => 'en'));

// A leader who may change everything; the locked and past boards are their own tests.
const boardAccess = vi.hoisted(() => ({
  changesSchedule: true,
  changesAvailability: true,
  resolvesSwaps: true,
}));
vi.mock('@/features/scheduling/hooks/use-board-access', () => ({
  useBoardAccess: () => boardAccess,
}));

const parked = vi.hoisted(() => ({ auditPanel: true }));

vi.mock('@church/app-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@church/app-config')>();
  return {
    ...actual,
    appConfig: {
      ...actual.appConfig,
      get parked() {
        return {
          ...actual.withAllParkedOn(actual.appConfig).parked,
          ...parked,
        };
      },
    } as AppConfig,
  };
});

const swapContextConsumer = vi.hoisted(() => vi.fn());

vi.mock(
  '@/features/scheduling/components/builder/swap-request/swap-request-context',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('@/features/scheduling/components/builder/swap-request/swap-request-context')
      >();
    const React = await import('react');
    const Consumer = React.memo(() => {
      swapContextConsumer(actual.useSwapRequestBoard());
      return null;
    });
    const Provider = ({
      value,
      children,
    }: React.ComponentProps<typeof actual.SwapRequestBoardProvider>) =>
      React.createElement(actual.SwapRequestBoardProvider, {
        value,
        children: React.createElement(
          React.Fragment,
          null,
          children,
          React.createElement(Consumer),
        ),
      });
    return { ...actual, SwapRequestBoardProvider: Provider };
  },
);

const droppableRenders = vi.hoisted(() => vi.fn());

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    useDroppable: (...args: Parameters<typeof actual.useDroppable>) => {
      droppableRenders(args[0].id);
      return actual.useDroppable(...args);
    },
  };
});

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    dismiss: vi.fn(),
  },
}));

const builderData: CycleBuilderData = {
  assignments: [],
  roles: [{ id: 'role-1', name: 'Greeter' }],
  events: [
    {
      participationId: 'participation-1',
      state: 'assigning',
      eventId: 'event-1',
      title: 'Sunday Gathering',
      start: '2026-08-02T09:00:00.000Z',
      end: '2026-08-02T11:00:00.000Z',
      status: 'scheduled',
      fillRatio: 0,
      peopleNeeded: 1,
      assignedCount: 0,
      eventTimeBlockCount: 1,
      eventTimeBlocks: [
        {
          eventTimeBlockId: 'event-time-block-1',
          label: 'Morning service',
          startTime: '2026-08-02T09:00:00.000Z',
          endTime: '2026-08-02T11:00:00.000Z',
          cancelled: false,
          included: true,
          peopleNeeded: 1,
          assignedCount: 0,
          shiftCount: 1,
          shifts: [
            {
              shiftId: 'shift-1',
              label: 'Morning service',
              eventTimeBlockId: 'event-time-block-1',
              startTime: '2026-08-02T09:00:00.000Z',
              endTime: '2026-08-02T11:00:00.000Z',
              cancelled: false,
              peopleNeeded: 1,
              assignedCount: 0,
              requirements: [
                {
                  id: 'requirement-role-1',
                  roleId: 'role-1',
                  sectorName: 'Main',
                  peopleNeeded: 1,
                },
              ],
              assignments: [],
              eligibleVolunteerCount: 1,
              eligibleVolunteers: [
                {
                  volunteerId: 'volunteer-1',
                  volunteerName: 'Grace Hopper',
                  answerState: 'available',
                  conflict: null,
                  qualifiedRoleIds: ['role-1'],
                  ministryAccessLevel: 'volunteer',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const existingAssignment = {
  id: 'assignment-1',
  churchId: 'church-1',
  eventTimeBlockId: 'event-time-block-1',
  participationId: 'participation-1',
  shiftId: 'shift-1',
  volunteerId: 'volunteer-1',
  roleId: 'role-1',
  shiftRequirementId: 'requirement-role-1',
  status: 'pending',
  assignedAt: '2026-07-01T10:00:00.000Z',
  lateMark: false,
  volunteerName: 'Grace Hopper',
} as const;

interface BoardDataInput {
  start?: string;
  state?: string;
}

function boardData({ start, state }: BoardDataInput): CycleBuilderData {
  const event = builderData.events[0];
  const eventTimeBlock = event.eventTimeBlocks[0];
  const shift = eventTimeBlock.shifts[0];
  return {
    ...builderData,
    assignments: [existingAssignment],
    events: [
      {
        ...event,
        start: start ?? event.start,
        state: state ?? event.state,
        assignedCount: 1,
        eventTimeBlocks: [
          {
            ...eventTimeBlock,
            assignedCount: 1,
            shifts: [
              {
                ...shift,
                peopleNeeded: 2,
                assignedCount: 1,
                requirements: [
                  {
                    ...shift.requirements[0],
                    peopleNeeded: 2,
                  },
                ],
                assignments: [existingAssignment],
                eligibleVolunteers: shift.eligibleVolunteers.map(
                  (volunteer) => ({ ...volunteer }),
                ),
              },
            ],
          },
        ],
      },
    ],
  };
}

beforeEach(() => {
  setTestClock({
    instant: parseInstant({ value: '2026-08-01T12:00:00.000Z' }),
  });
});

afterEach(() => {
  resetClock();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface RenderBuilderInput {
  createAssignment?: () => Promise<CreateAssignmentAnswer>;
  moveAssignment?: () => Promise<CreateAssignmentAnswer>;
  data?: CycleBuilderData;
  swapRequests?: LeaderSwapRequest[];
  selectedSwapRequestId?: string;
  onSelectSwapRequest?: (id: string | undefined) => void;
  onSendUpdates?: () => void;
  churchTimezone?: string;
}

/** Stands in for the route's Publicar, which reads the Schedule summary. */
function PublishStub() {
  return <button type="button">{m.builder_ui_publish()}</button>;
}

function renderBuilder({
  createAssignment,
  moveAssignment,
  data = builderData,
  swapRequests,
  selectedSwapRequestId,
  onSelectSwapRequest,
  onSendUpdates = vi.fn(),
  churchTimezone,
}: RenderBuilderInput = {}) {
  const mutateAsync = vi.fn(
    createAssignment ?? (() => Promise.resolve({ warnings: [] })),
  );
  const move = vi.fn(
    moveAssignment ?? (() => Promise.resolve({ warnings: [] })),
  );
  const onOpenExport = vi.fn();
  renderWithProviders(
    <CycleBuilder
      data={data}
      selectedDates={[]}
      onSelectedDatesChange={vi.fn()}
      onSendUpdates={onSendUpdates}
      onOpenExport={onOpenExport}
      publishAction={<PublishStub />}
      screenSwitch={<nav aria-label={m.schedule_switch_label()} />}
      cycleId="cycle-1"
      ministryId="ministry-1"
      cycleName="Agosto 2026"
      cycleStartDate="2026-08-01"
      cycleEndDate="2026-08-31"
      createAssignment={{ isPending: false, mutateAsync }}
      deleteAssignment={{ isPending: false, mutateAsync: vi.fn() }}
      reassignAssignment={{ isPending: false, mutateAsync: vi.fn() }}
      moveAssignment={{ isPending: false, mutateAsync: move }}
      swapRequests={swapRequests}
      selectedSwapRequestId={selectedSwapRequestId}
      onSelectSwapRequest={onSelectSwapRequest}
    />,
    { churchTimezone },
  );
  return { mutateAsync, move, onOpenExport };
}

async function assignGraceHopper() {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Add' }));
  await user.click(await screen.findByTestId('suggestion-option'));
}

// JSDOM has no layout: model the source, drop zones and dnd-kit overlay at
// the dimensions a browser computes from the overlay's inline size.
function setupDragGeometry() {
  class TestPointerEvent extends MouseEvent {
    readonly isPrimary = true;
    readonly pointerId = 1;
  }
  vi.stubGlobal('PointerEvent', TestPointerEvent);
  return vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const id = this.dataset.testid;
      const x =
        id === 'cycle-requirement-side'
          ? 100
          : id === 'cycle-requirement-wrong-role'
            ? 200
            : id === 'cycle-requirement-wrong-shift'
              ? 300
              : 0;
      const size =
        id === 'volunteer-card' ||
        id === 'cycle-requirement-side' ||
        id === 'cycle-requirement-wrong-role' ||
        id === 'cycle-requirement-wrong-shift' ||
        (this.style.position === 'fixed' && this.style.width === '50px') ||
        this.getAttribute('aria-label') ===
          'Drag Grace Hopper to another sector'
          ? 50
          : 0;
      return {
        x,
        y: 0,
        left: x,
        top: 0,
        right: x + size,
        bottom: size,
        width: size,
        height: size,
        toJSON: () => ({}),
      };
    });
}

const expectDragOverSide = () =>
  expect(screen.getByTestId('cycle-requirement-side')).toHaveClass(
    'border-primary',
  );

describe('moving assignments', () => {
  it('keeps volunteer presentation flat while its drag moves over one target', async () => {
    setupDragGeometry();
    const data = structuredClone(builderData);
    data.events[0].eventTimeBlocks[0].shifts[0].requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    const formatName = vi.spyOn(volunteerInitials, 'formatVolunteerInitials');
    renderBuilder({ data });
    const grip = screen.getByTestId('volunteer-card-grip');
    fireEvent.pointerDown(grip, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
    await waitFor(() =>
      expect(screen.getAllByTestId('volunteer-card')).toHaveLength(2),
    );
    fireEvent.pointerMove(document, { clientX: 120, clientY: 10 });
    await waitFor(expectDragOverSide);
    formatName.mockClear();
    fireEvent.pointerMove(document, { clientX: 121, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 122, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 123, clientY: 10 });
    expect(formatName).not.toHaveBeenCalled();
    fireEvent.pointerUp(document, { clientX: 123, clientY: 10 });
  });

  it('keeps picker work flat during movement over the same target', async () => {
    setupDragGeometry();
    const data = structuredClone(builderData);
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    const pickerRenders = vi.spyOn(picker, 'AssignmentPicker');
    renderBuilder({ data });
    const source = screen.getByRole('button', {
      name: 'Drag Grace Hopper to another sector',
    });
    fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
    await waitFor(() => expect(source).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerMove(document, { clientX: 120, clientY: 10 });
    await waitFor(expectDragOverSide);
    pickerRenders.mockClear();
    fireEvent.pointerMove(document, { clientX: 121, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 122, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 123, clientY: 10 });
    expect(pickerRenders).not.toHaveBeenCalled();
    fireEvent.pointerUp(document, { clientX: 123, clientY: 10 });
  });

  it('moves a dragged assignment to another sector and renders it there', async () => {
    setupDragGeometry();
    const data = structuredClone(builderData);
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    const move = vi.fn();
    function Board() {
      const [board, setBoard] = useState(data);
      return (
        <CycleBuilder
          data={board}
          selectedDates={[]}
          onSelectedDatesChange={vi.fn()}
          cycleId="cycle-1"
          ministryId="ministry-1"
          cycleStartDate="2026-08-01"
          cycleEndDate="2026-08-31"
          createAssignment={{ isPending: false, mutateAsync: vi.fn() }}
          deleteAssignment={{ isPending: false, mutateAsync: vi.fn() }}
          reassignAssignment={{ isPending: false, mutateAsync: vi.fn() }}
          moveAssignment={{
            isPending: false,
            mutateAsync: async (input) => {
              move(input);
              const next = structuredClone(board);
              next.events[0].eventTimeBlocks[0].shifts[0].assignments[0].shiftRequirementId =
                input.body.shiftRequirementId;
              next.assignments[0].shiftRequirementId =
                input.body.shiftRequirementId;
              setBoard(next);
              return { warnings: [] };
            },
          }}
        />
      );
    }
    renderWithProviders(<Board />);
    const source = screen.getByRole('button', {
      name: 'Drag Grace Hopper to another sector',
    });
    fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
    await waitFor(() => expect(source).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerMove(document, { clientX: 120, clientY: 10 });
    await waitFor(expectDragOverSide);
    fireEvent.pointerUp(document, { clientX: 120, clientY: 10 });
    await waitFor(() =>
      expect(move).toHaveBeenCalledWith({
        assignmentId: 'assignment-1',
        body: { shiftRequirementId: 'side' },
      }),
    );
    expect(
      within(screen.getByTestId('cycle-requirement-side')).getByText(
        'Grace Hopper',
      ),
    ).toBeVisible();
    expect(
      within(
        screen.getByTestId('cycle-requirement-requirement-role-1'),
      ).queryByText('Grace Hopper'),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['another role in the same Shift', 220],
    ['the same Role in another Shift', 320],
  ])('does not move onto %s', async (_description, destinationX) => {
    setupDragGeometry();
    const data = structuredClone(builderData);
    data.roles.push({ id: 'role-2', name: 'Helper' });
    const block = data.events[0].eventTimeBlocks[0];
    const shift = block.shifts[0];
    shift.requirements.push(
      { id: 'side', roleId: 'role-1', sectorName: 'Side', peopleNeeded: 1 },
      {
        id: 'wrong-role',
        roleId: 'role-2',
        sectorName: 'Other role',
        peopleNeeded: 1,
      },
    );
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    block.shifts.push({
      ...structuredClone(shift),
      shiftId: 'shift-2',
      assignments: [],
      requirements: [
        {
          id: 'wrong-shift',
          roleId: 'role-1',
          sectorName: 'Other shift',
          peopleNeeded: 1,
        },
      ],
    });
    const { move } = renderBuilder({ data });
    const source = screen.getByRole('button', {
      name: 'Drag Grace Hopper to another sector',
    });
    fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
    await waitFor(() => expect(source).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerMove(document, { clientX: 120, clientY: 10 });
    await waitFor(expectDragOverSide);
    fireEvent.pointerMove(document, { clientX: destinationX, clientY: 10 });
    // A refused slot takes the drop, so it is never painted as a target.
    await waitFor(() =>
      expect(screen.getByTestId('cycle-requirement-side')).not.toHaveClass(
        'border-primary',
      ),
    );
    fireEvent.pointerUp(document, { clientX: destinationX, clientY: 10 });
    expect(
      await screen.findAllByText(m.builder_ui_move_refused_elsewhere()),
    ).not.toHaveLength(0);
    expect(move).not.toHaveBeenCalled();
    expect(
      within(
        screen.getByTestId('cycle-requirement-requirement-role-1'),
      ).getByText('Grace Hopper'),
    ).toBeVisible();
  });

  it('keeps a failed move on the destination with a retry', async () => {
    const data = structuredClone(builderData);
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    const { move } = renderBuilder({
      data,
      moveAssignment: () => Promise.reject(new Error('No connection')),
    });
    const user = userEvent.setup();
    await user.click(screen.getByTestId('assignment-chip'));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    await user.click(screen.getByRole('button', { name: 'Side' }));
    expect(move).toHaveBeenCalledWith({
      assignmentId: 'assignment-1',
      body: { shiftRequirementId: 'side' },
    });
    expect(
      await screen.findByTestId('cycle-failed-assignment-retry'),
    ).toBeVisible();
    await user.click(screen.getByTestId('cycle-failed-assignment-retry'));
    await waitFor(() => expect(move).toHaveBeenCalledTimes(2));
  });
});

describe('CycleBuilder move with every other place full (#1637)', () => {
  function boardWithFullSide() {
    const data = structuredClone(builderData);
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 0,
    });
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    return data;
  }

  it('keeps Move, with the full place marked, disabled and reachable', async () => {
    const { move } = renderBuilder({ data: boardWithFullSide() });
    const user = userEvent.setup();

    await user.click(screen.getByTestId('assignment-chip'));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const target = screen.getByRole('button', { name: /Side\s*Full/ });

    expect(target).toHaveAttribute('aria-disabled', 'true');
    target.focus();
    expect(target).toHaveFocus();
    await user.keyboard('{Enter}');
    await user.click(target);
    expect(move).not.toHaveBeenCalled();
  });

  it('keeps the grip and refuses a drop on the full place', async () => {
    setupDragGeometry();
    const { move } = renderBuilder({ data: boardWithFullSide() });
    const source = screen.getByRole('button', {
      name: 'Drag Grace Hopper to another sector',
    });

    fireEvent.pointerDown(source, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(document, { clientX: 20, clientY: 10 });
    await waitFor(() => expect(source).toHaveAttribute('aria-pressed', 'true'));
    fireEvent.pointerMove(document, { clientX: 120, clientY: 10 });
    fireEvent.pointerUp(document, { clientX: 120, clientY: 10 });

    // dnd-kit swallows clicks for 50 ms after a drag; the next test clicks.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(move).not.toHaveBeenCalled();
  });
});

describe('CycleBuilder rail selection wiring (#217)', () => {
  // apps/web/tests/scheduling/builder-reverse-highlight.spec.ts (moved down):
  // the override/unqualified/none tiers already have direct cell-level proof
  // (cycle-builder-cell.component.test.tsx) and the rail's own selection
  // toggle has card-level proof (volunteer-card.component.test.tsx); what was
  // still only proven end-to-end was the plumbing this composed render
  // exercises — a rail pick reaching the matching cell as the 'ready' tier,
  // and clearing it putting the board back.
  it('lights the cell a selected volunteer fits and clearing the pick puts it back', async () => {
    const user = userEvent.setup();
    renderBuilder();

    const cell = screen.getByTestId('cycle-requirement-requirement-role-1');
    expect(cell).toHaveAttribute('data-selected-fit', 'none');

    const selectShift = screen.getAllByTestId('volunteer-select-shift')[0];
    await user.click(selectShift);

    expect(cell).toHaveAttribute('data-selected-fit', 'ready');
    expect(selectShift).toHaveAttribute('aria-pressed', 'true');

    await user.click(selectShift);

    expect(cell).toHaveAttribute('data-selected-fit', 'none');
  });
});

describe('CycleBuilder pick on a stacked layout', () => {
  async function pickFirstPerson(width: number) {
    atViewportWidth(width);
    const user = userEvent.setup();
    renderBuilder();
    const selectShift = screen.getAllByTestId('volunteer-select-shift')[0];
    await user.click(selectShift);
    return { user, selectShift };
  }

  it('takes the focus to the Shifts, and Escape or Cancelar brings it back', async () => {
    const { user, selectShift } = await pickFirstPerson(390);

    const line = screen.getByTestId('pick-shift-line');
    const assign = document.querySelector('[data-pick-assign]');
    expect(assign).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(line).not.toBeInTheDocument();
    expect(selectShift).toHaveFocus();
    expect(selectShift).toHaveAttribute('aria-pressed', 'false');

    await user.click(selectShift);
    await user.click(
      within(screen.getByTestId('pick-shift-line')).getByRole('button', {
        name: m.builder_ui_cancel(),
      }),
    );
    expect(screen.queryByTestId('pick-shift-line')).toBeNull();
    expect(selectShift).toHaveFocus();
  });

  it('shows no line where the list sits beside the board', async () => {
    const { selectShift } = await pickFirstPerson(1440);

    expect(screen.queryByTestId('pick-shift-line')).toBeNull();
    expect(selectShift).toHaveFocus();
  });
});

describe('CycleBuilder header (B-4)', () => {
  it('replaces the hero with the cycle, its window and its counters only', () => {
    renderBuilder();

    const header = screen.getByTestId('cycle-builder-header');
    expect(header).toHaveTextContent('Agosto 2026');
    expect(header).toHaveTextContent('01/08 – 31/08/2026');
    // The plain inventory counters Planning and Prepare also carry.
    expect(screen.getByTestId('cycle-builder-event-count')).toHaveTextContent(
      '1',
    );
    expect(
      screen.getByTestId('cycle-builder-event-time-block-count'),
    ).toHaveTextContent('1');
    expect(screen.getByTestId('cycle-builder-shift-count')).toHaveTextContent(
      '1',
    );
    expect(
      screen.getByTestId('cycle-builder-assigned-count'),
    ).toHaveTextContent('0');
    // The vagas meter moved to the Escala column; the header holds no actions.
    expect(
      within(header).queryByTestId('cycle-builder-progress'),
    ).not.toBeInTheDocument();
    expect(within(header).queryByRole('button')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Map the cycle, then place with confidence/),
    ).not.toBeInTheDocument();
  });

  it('calls placed people Escalados, never Designados', () => {
    expect(m.builder_header_assigned({}, { locale: 'pt-BR' })).toBe(
      'Escalados',
    );
  });
});

describe('Montar escala work bar', () => {
  it('puts the switch first in the action row, ahead of the Schedule actions', () => {
    renderBuilder();

    const bar = screen.getByTestId('cycle-builder-work-bar');
    const screens = within(bar).getByRole('navigation', {
      name: m.schedule_switch_label(),
    });
    const actions = within(bar).getByTestId('cycle-builder-schedule-actions');
    expect(bar.firstElementChild).toContainElement(screens);
    expect(actions).not.toContainElement(screens);
    expect(
      screens.compareDocumentPosition(actions) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('meters the filled places as Vagas in the action row, with the actions in row order', () => {
    renderBuilder();

    const bar = screen.getByTestId('cycle-builder-work-bar');
    const meter = within(bar).getByTestId('cycle-builder-progress');
    // One shift, one required role, nobody on it yet — read straight off the
    // builder data, so it tracks every write the board applies.
    // The visible cells, without the progressbar's hidden screen-reader text.
    const [title, , value] = Array.from(meter.children);
    expect(`${title?.textContent}${value?.textContent}`).toBe(
      `${m.builder_meter_places()}0/1`,
    );
    expect(within(meter).getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      '0 of 1 place filled',
    );
    const actions = within(
      within(bar).getByTestId('cycle-builder-schedule-actions'),
    ).getAllByRole('button');
    expect(actions.map((button) => button.textContent)).toEqual([
      m.builder_ui_audit(),
      m.export_open(),
      m.builder_proposal_open(),
      m.builder_ui_publish(),
    ]);
  });

  it('opens Exportar from its button', async () => {
    const { onOpenExport } = renderBuilder();

    await userEvent.click(
      screen.getByRole('button', { name: m.export_open() }),
    );

    expect(onOpenExport).toHaveBeenCalledOnce();
  });

  it('makes Enviar atualizações the primary once published, with Sugerir and Publicar gone', async () => {
    const data = boardData({ state: 'published' });
    data.affectedVolunteerCount = 3;
    const onSendUpdates = vi.fn();
    renderBuilder({ data, onSendUpdates });

    const bar = screen.getByTestId('cycle-builder-work-bar');
    const send = within(bar).getByRole('button', {
      name: m.builder_send_updates({ count: 3 }),
    });
    expect(send).toHaveClass('bg-primary');
    expect(
      screen.queryByRole('button', { name: m.builder_proposal_open() }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: m.builder_ui_publish() }),
    ).not.toBeInTheDocument();
    await userEvent.click(send);
    expect(onSendUpdates).toHaveBeenCalledOnce();
  });

  it('keeps Publicar the one primary when an added Event is publishable again beside unsent updates', () => {
    const data = boardData({});
    data.affectedVolunteerCount = 2;
    renderBuilder({ data });

    expect(
      screen.getByRole('button', {
        name: m.builder_send_updates({ count: 2 }),
      }),
    ).toHaveClass('border-border', 'bg-background');
    expect(
      screen.getByRole('button', { name: m.builder_ui_publish() }),
    ).toBeVisible();
  });

  describe('below lg', () => {
    beforeEach(() => {
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query: string) =>
          ({
            matches: query !== LG_MEDIA_QUERY,
            media: query,
            onchange: null,
            addListener: () => {},
            removeListener: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            dispatchEvent: () => false,
          }) as MediaQueryList,
      );
    });

    it('shows the primary beside Mais ações, which holds Exportar and Sugerir in bar order', async () => {
      const { onOpenExport } = renderBuilder({ data: boardData({}) });

      const bar = screen.getByTestId('cycle-builder-work-bar');
      expect(
        within(bar).getByRole('button', { name: m.builder_ui_publish() }),
      ).toBeVisible();
      expect(
        within(bar).queryByRole('button', { name: m.export_open() }),
      ).not.toBeInTheDocument();
      await userEvent.click(
        within(bar).getByRole('button', { name: m.builder_more_actions() }),
      );
      const items = await screen.findAllByRole('menuitem');
      expect(items.map((item) => item.textContent)).toEqual([
        m.builder_ui_audit(),
        m.export_open(),
        m.builder_proposal_open(),
      ]);
      await userEvent.click(
        screen.getByRole('menuitem', { name: m.export_open() }),
      );
      expect(onOpenExport).toHaveBeenCalledOnce();
    });

    it('shows the actions inline, with no menu, when there is no primary, and writes why Sugerir waits', () => {
      parked.auditPanel = false;
      try {
        renderBuilder({ data: boardData({ state: 'preparing' }) });

        const bar = screen.getByTestId('cycle-builder-work-bar');
        expect(
          within(bar).getByRole('button', { name: m.export_open() }),
        ).toBeVisible();
        expect(
          within(bar).getByRole('button', {
            name: m.builder_proposal_open(),
          }),
        ).toHaveAttribute('aria-disabled', 'true');
        expect(
          within(bar).queryByRole('button', {
            name: m.builder_more_actions(),
          }),
        ).not.toBeInTheDocument();
        expect(
          within(bar).getByText(m.builder_proposal_disabled_no_availability(), {
            selector: 'p',
          }),
        ).toBeVisible();
      } finally {
        parked.auditPanel = true;
      }
    });
  });
});

describe('Unavailable assignment confirmation', () => {
  function unavailableData(): CycleBuilderData {
    const data = structuredClone(builderData);
    data.events[0].eventTimeBlocks[0].shifts[0].eligibleVolunteers[0].answerState =
      'unavailable';
    data.events[0].eventTimeBlocks[0].shifts[0].label = 'Kids shift';
    return data;
  }

  it('cancels without writing and confirms the named volunteer and shift once', async () => {
    const user = userEvent.setup();
    const { mutateAsync } = renderBuilder({ data: unavailableData() });
    await assignGraceHopper();
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Grace Hopper');
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Kids shift');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(mutateAsync).not.toHaveBeenCalled();
    await user.click(
      screen.getByRole('button', {
        name: m.builder_unavailable_confirm_cancel(),
      }),
    );
    expect(mutateAsync).not.toHaveBeenCalled();
    await assignGraceHopper();
    await user.click(
      screen.getByRole('button', {
        name: m.builder_unavailable_confirm_action(),
      }),
    );
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledOnce());
  });
});

describe('Assignment refusal', () => {
  it('shows the localized HTTP refusal in the failed write', async () => {
    const error = new AxiosError(
      'Request failed with status code 409',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        data: { error: 'HARD_CONSTRAINT_VIOLATION', message: 'Already booked' },
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
      },
    );
    renderBuilder({ createAssignment: () => Promise.reject(error) });
    await assignGraceHopper();
    expect(await screen.findByText('Already booked')).toBeVisible();
  });

  it('shows the server refusal without offering collision actions', async () => {
    const data = structuredClone(builderData);
    data.assignments = [
      { ...existingAssignment, id: 'elsewhere', shiftId: 'other-shift' },
    ];
    renderBuilder({
      data,
      createAssignment: () => Promise.reject(new Error('Volunteer is booked')),
    });

    await assignGraceHopper();

    expect(await screen.findByText('Assignment failed')).toBeVisible();
    expect(
      screen.queryByText('Volunteer already assigned'),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Assign to both')).not.toBeInTheDocument();
  });
});

describe('CycleBuilder assignment announcements (B-3)', () => {
  it('announces a saved assignment in a live region, not only in a toast', async () => {
    renderBuilder();

    const announcer = screen.getByTestId('cycle-builder-announcer');
    expect(announcer).toHaveAttribute('aria-live', 'polite');
    expect(announcer).toHaveTextContent('');

    await assignGraceHopper();

    // Sonner renders away from the board a screen-reader user is on, so the
    // only signal a write landed used to be visual.
    await waitFor(() =>
      expect(announcer).toHaveTextContent(
        'Assigned Grace Hopper to Morning service',
      ),
    );
  });

  it('announces a rejected assignment, naming the person and the time block', async () => {
    renderBuilder({
      createAssignment: () => Promise.reject(new Error('Volunteer is booked')),
    });

    await assignGraceHopper();

    await waitFor(() =>
      expect(screen.getByTestId('cycle-builder-announcer')).toHaveTextContent(
        'Could not assign Grace Hopper to Morning service: Assignment failed',
      ),
    );
  });
});

describe('CycleBuilder Wrap-up warning (#1740)', () => {
  beforeEach(() => {
    vi.mocked(toast.success).mockClear();
    vi.mocked(toast.warning).mockClear();
  });

  const wrapUpAnswer: CreateAssignmentAnswer = {
    warnings: [
      {
        type: 'UNAVAILABLE',
        details: 'Volunteer is marked unavailable for this shift',
      },
      {
        type: 'WRAP_UP',
        details: 'in Louvor',
        ministryName: 'Louvor',
        until: '2026-08-02T14:30:00.000Z',
      },
      {
        type: 'WRAP_UP',
        details: 'in Mídia',
        ministryName: 'Mídia',
        until: '2026-08-02T15:05:00.000Z',
      },
    ],
  };

  it.each([
    [
      'pt-BR',
      'Grace Hopper ainda está no tempo de encerramento de Louvor até 11:30. ' +
        'Grace Hopper ainda está no tempo de encerramento de Mídia até 12:05.',
    ],
    [
      'en',
      "Grace Hopper is still in Louvor's wrap-up time until 11:30. " +
        "Grace Hopper is still in Mídia's wrap-up time until 12:05.",
    ],
  ] as const)('replaces the success toast with one warning toast naming every window, in %s', async (locale, text) => {
    overwriteGetLocale(() => locale);
    renderBuilder({
      createAssignment: () => Promise.resolve(wrapUpAnswer),
      churchTimezone: 'America/Sao_Paulo',
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: m.builder_ui_add() }));
    await user.click(await screen.findByTestId('suggestion-option'));

    await waitFor(() =>
      expect(screen.getByTestId('cycle-builder-announcer')).toHaveTextContent(
        text,
      ),
    );
    expect(toast.warning).toHaveBeenCalledTimes(1);
    expect(toast.warning).toHaveBeenCalledWith(
      text,
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('warns after a move, in the same toast place', async () => {
    const data = structuredClone(builderData);
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    shift.assignments.push(existingAssignment);
    data.assignments.push(existingAssignment);
    renderBuilder({
      data,
      moveAssignment: () => Promise.resolve(wrapUpAnswer),
    });
    const user = userEvent.setup();

    await user.click(screen.getByTestId('assignment-chip'));
    await user.click(screen.getByRole('button', { name: 'Move' }));
    await user.click(screen.getByRole('button', { name: 'Side' }));

    await waitFor(() => expect(toast.warning).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining("Louvor's wrap-up time"),
      expect.objectContaining({ duration: expect.any(Number) }),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('keeps the success toast when the answer has only other warnings', async () => {
    renderBuilder({
      createAssignment: () =>
        Promise.resolve({ warnings: wrapUpAnswer.warnings.slice(0, 1) }),
    });

    await assignGraceHopper();

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Assigned Grace Hopper to Morning service',
      ),
    );
    expect(toast.warning).not.toHaveBeenCalled();
  });
});

describe('CycleBuilder toolbar and requirement affordances', () => {
  it('opens the Audit log panel when the switch is on', async () => {
    renderBuilder();

    await userEvent.click(screen.getByRole('button', { name: 'Audit log' }));

    expect(await screen.findByText('Audit Log')).toBeVisible();
  });

  it('hides the Audit log button when the switch is off', () => {
    parked.auditPanel = false;
    try {
      renderBuilder();

      expect(
        screen.getByRole('button', {
          name: m.builder_ui_publish({}, { locale: 'en' }),
        }),
      ).toBeVisible();
      expect(
        screen.queryByRole('button', { name: 'Audit log' }),
      ).not.toBeInTheDocument();
    } finally {
      parked.auditPanel = true;
    }
  });

  it('shows Send updates only when Volunteers have unsent changes', () => {
    const data = boardData({ state: 'published' });
    data.affectedVolunteerCount = 2;
    renderBuilder({ data });
    expect(
      screen.getByRole('button', {
        name: m.builder_send_updates({ count: 2 }),
      }),
    ).toBeVisible();
  });

  it('hides Send updates when there are no unsent changes', () => {
    const data = boardData({ state: 'published' });
    data.affectedVolunteerCount = 0;
    renderBuilder({ data });
    expect(
      screen.queryByRole('button', { name: /Send updates/ }),
    ).not.toBeInTheDocument();
  });

  it('offers Publicar only while a live Event can be published', () => {
    const data = boardData({});
    const event = data.events[0];
    if (!event) throw new Error('missing Event');
    data.events = [{ ...event, status: 'cancelled' }];
    renderBuilder({ data });
    expect(
      screen.queryByRole('button', { name: m.builder_ui_publish() }),
    ).not.toBeInTheDocument();
  });

  it('hides Publish once published while retaining board affordances', () => {
    renderBuilder({
      data: boardData({
        start: '2026-08-01T12:00:00.000Z',
        state: 'published',
      }),
    });

    expect(
      screen.queryByRole('button', {
        name: m.builder_ui_publish({}, { locale: 'en' }),
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Audit log' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Add' })).toBeVisible();
    expect(
      screen.getByTestId('cycle-requirement-requirement-role-1'),
    ).toHaveAttribute('data-drop-target', 'append');
    expect(screen.getByTestId('cycle-assignment-assignment-1')).toHaveAttribute(
      'data-drop-target',
      'replace',
    );
    expect(screen.getAllByTestId('volunteer-select-shift')).not.toHaveLength(0);
    for (const grip of screen.getAllByTestId('volunteer-card-grip')) {
      expect(grip).not.toBeDisabled();
    }
  });
});

describe('Assignment proposal preview', () => {
  const proposal = {
    additions: [
      {
        volunteerId: 'volunteer-2',
        volunteerName: 'Ada Lovelace',
        shiftRequirementId: 'requirement-role-1',
        shiftId: 'shift-1',
        reason: {
          eligibleShiftCount: 1,
          needCandidateCount: 2,
          decidedBy: 'fewest_cycle_assignments' as const,
        },
      },
    ],
    gaps: [],
    excludedUnconfirmedCount: 2,
    emptyReason: null,
    reviewToken: 'review-token-1',
  };

  const outcome = {
    applicationKey: 'key',
    appliedAt: '2026-08-01T10:00:00.000Z',
    replayed: false,
    additions: [
      {
        assignmentId: 'assignment-new',
        shiftRequirementId: 'requirement-role-1',
        volunteerId: 'volunteer-2',
      },
    ],
  };

  function conflict(message: string) {
    return new AxiosError(
      'Request failed with status code 409',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        data: { error: 'ASSIGNMENT_PROPOSAL_STALE', message },
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
      },
    );
  }

  async function openPreview() {
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );
    await waitForDialogFocus();
    return screen.findByTestId('assignment-proposal-preview');
  }

  it('previews additions, existing Assignments and reasons, and discards without writing', async () => {
    const getProposal = vi
      .spyOn(adminApi, 'getAssignmentProposal')
      .mockResolvedValue(proposal);
    const { mutateAsync } = renderBuilder({ data: boardData({}) });

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );

    const preview = await screen.findByTestId('assignment-proposal-preview');
    // The body is the ScrollArea's viewport: it scrolls, not the dialog.
    const scrollBody = screen.getByTestId('proposal-scroll-body');
    expect(scrollBody).toHaveAttribute('data-slot', 'scroll-area-viewport');
    expect(scrollBody).toHaveStyle({ overflow: 'scroll' });
    expect(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    ).toBeVisible();
    expect(getProposal).toHaveBeenCalledWith('cycle-1', {
      ministryId: 'ministry-1',
    });
    expect(
      screen.getByRole('heading', { name: m.builder_proposal_title() }),
    ).toBeVisible();
    expect(
      screen.getByText(m.builder_proposal_stat_additions_one()),
    ).toBeVisible();
    expect(
      screen.getByText(m.builder_proposal_unconfirmed_many({ count: 2 })),
    ).toBeVisible();
    expect(within(preview).getAllByText('Sunday Gathering')[0]).toBeVisible();
    expect(within(preview).getAllByText('Greeter · Main')[0]).toBeVisible();
    // The volunteer already there reads first and muted, then the pick.
    const rows = within(preview).getAllByRole('row');
    const existingRow = rows.findIndex((row) =>
      within(row).queryByText('Grace Hopper'),
    );
    const pickRow = rows.findIndex((row) =>
      within(row).queryByText('Ada Lovelace'),
    );
    expect(existingRow).toBeGreaterThan(-1);
    expect(existingRow).toBeLessThan(pickRow);
    expect(
      within(rows[existingRow]).getByText(
        new RegExp(m.builder_proposal_existing()),
      ),
    ).toBeVisible();
    expect(
      within(preview).getByRole('checkbox', { name: /Ada Lovelace/ }),
    ).toBeChecked();
    await userEvent.click(
      within(preview).getByRole('button', {
        name: m.builder_proposal_why_for({ name: 'Ada Lovelace' }),
      }),
    );
    for (const line of [
      m.builder_proposal_reason_need_many({ count: 2 }),
      m.builder_proposal_reason_shifts_one(),
      m.builder_proposal_reason_workload(),
    ])
      expect(await screen.findByText(line)).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_discard() }),
    );

    await waitFor(() =>
      expect(
        screen.queryByTestId('assignment-proposal-preview'),
      ).not.toBeInTheDocument(),
    );
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('keeps Apply off once every pick is excluded', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(proposal);
    const apply = vi.spyOn(adminApi, 'applyAssignmentProposal');
    renderBuilder({ data: boardData({}) });
    const preview = await openPreview();
    const include = within(preview).getByRole('checkbox', {
      name: /Ada Lovelace/,
    });
    await userEvent.click(include);
    expect(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 0, total: 1 }),
      }),
    ).toBeDisabled();
    expect(apply).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole('tab', {
        name: new RegExp(m.builder_proposal_tab_volunteers()),
      }),
    );
    expect(
      within(preview).getByRole('rowheader', { name: 'Ada Lovelace' }),
    ).toBeVisible();
    expect(
      within(preview).getByRole('button', {
        name: m.builder_proposal_include_volunteer({ name: 'Ada Lovelace' }),
      }),
    ).toBeVisible();
  });

  it('applies exactly the reviewed pairs once and reports the added Assignments without publishing', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(proposal);
    let resolveApply: (value: typeof outcome) => void = () => {};
    const apply = vi.spyOn(adminApi, 'applyAssignmentProposal').mockReturnValue(
      new Promise((resolve) => {
        resolveApply = resolve;
      }),
    );
    const publishCycle = vi.spyOn(adminApi, 'publishCycle');
    renderBuilder({ data: boardData({}) });
    await openPreview();

    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    );

    const pending = screen.getByRole('button', {
      name: m.builder_proposal_applying(),
    });
    expect(pending).toBeDisabled();
    expect(
      screen.getByRole('button', { name: m.builder_proposal_discard() }),
    ).toBeDisabled();
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(
      'cycle-1',
      {
        applicationKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
        reviewToken: 'review-token-1',
        additions: [
          {
            shiftRequirementId: 'requirement-role-1',
            volunteerId: 'volunteer-2',
          },
        ],
      },
      { ministryId: 'ministry-1' },
    );

    resolveApply(outcome);

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        m.builder_proposal_applied({ count: 1 }),
      ),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId('assignment-proposal-preview'),
      ).not.toBeInTheDocument(),
    );
    expect(publishCycle).not.toHaveBeenCalled();
  });

  it('retries an unconfirmed Apply with the same key and recovers its outcome', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(proposal);
    const apply = vi
      .spyOn(adminApi, 'applyAssignmentProposal')
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
      .mockResolvedValueOnce({ ...outcome, replayed: true });
    renderBuilder({ data: boardData({}) });
    await openPreview();

    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      m.builder_proposal_apply_unknown(),
    );
    expect(
      screen.queryByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_apply_retry() }),
    );

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        m.builder_proposal_applied({ count: 1 }),
      ),
    );
    const [[, firstBody], [, retryBody]] = apply.mock.calls;
    expect(retryBody).toEqual(firstBody);
  });

  it('shows a stale refusal and offers only a fresh review, with a new key', async () => {
    const getProposal = vi
      .spyOn(adminApi, 'getAssignmentProposal')
      .mockResolvedValue(proposal);
    const apply = vi
      .spyOn(adminApi, 'applyAssignmentProposal')
      .mockRejectedValueOnce(conflict('The proposal is out of date.'))
      .mockResolvedValueOnce(outcome);
    renderBuilder({ data: boardData({}) });
    await openPreview();

    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The proposal is out of date.',
    );
    expect(
      screen.queryByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_refresh() }),
    );
    await waitFor(() => expect(getProposal).toHaveBeenCalledTimes(2));
    await userEvent.click(
      await screen.findByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    );

    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    const [[, firstBody], [, secondBody]] = apply.mock.calls;
    expect(secondBody?.applicationKey).not.toBe(firstBody?.applicationKey);
  });

  it('offers no Apply for an empty proposal', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue({
      ...proposal,
      additions: [],
      emptyReason: 'no_confirmed_responses',
    });
    renderBuilder({ data: boardData({}) });
    await openPreview();

    expect(
      screen.queryByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 1 }),
      }),
    ).not.toBeInTheDocument();
  });

  it('explains an empty proposal and names the open places', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue({
      additions: [],
      gaps: [
        {
          shiftRequirementId: 'requirement-role-1',
          shiftId: 'shift-1',
          remaining: 1,
        },
      ],
      excludedUnconfirmedCount: 1,
      emptyReason: 'no_confirmed_responses',
      reviewToken: 'review-token-empty',
    });
    renderBuilder({ data: boardData({}) });

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );

    const preview = await screen.findByTestId('assignment-proposal-preview');
    expect(
      screen.queryByText(m.builder_proposal_stat_additions_many({ count: 0 })),
    ).not.toBeInTheDocument();
    expect(
      within(preview).getByText(m.builder_proposal_empty_no_confirmed()),
    ).toBeVisible();
    expect(
      screen.getByText(m.builder_proposal_unconfirmed_one()),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('tab', {
        name: new RegExp(
          m.builder_proposal_tab_gaps({ count: 1 }).replace(/[()]/g, '\\$&'),
        ),
      }),
    );
    expect(
      within(screen.getByRole('tabpanel')).getByText(
        new RegExp(m.builder_proposal_gap_one()),
      ),
    ).toBeVisible();
  });

  /** Day one: the base Sunday shift (1 of 2 filled). Day two: a Wednesday
   * shift needing two, empty. */
  function twoDayBoard(): CycleBuilderData {
    const base = boardData({});
    const sunday = base.events[0];
    const sundayShift = sunday.eventTimeBlocks[0].shifts[0];
    const wednesdayShift = {
      ...sundayShift,
      shiftId: 'shift-2',
      eventTimeBlockId: 'event-time-block-2',
      startTime: '2026-08-05T22:00:00.000Z',
      endTime: '2026-08-05T23:30:00.000Z',
      assignedCount: 0,
      requirements: [
        { ...sundayShift.requirements[0], id: 'requirement-role-2' },
      ],
      assignments: [],
    };
    return {
      ...base,
      events: [
        sunday,
        {
          ...sunday,
          participationId: 'participation-2',
          eventId: 'event-2',
          title: 'Midweek Prayer',
          start: wednesdayShift.startTime,
          end: wednesdayShift.endTime,
          assignedCount: 0,
          eventTimeBlocks: [
            {
              ...sunday.eventTimeBlocks[0],
              eventTimeBlockId: 'event-time-block-2',
              startTime: wednesdayShift.startTime,
              endTime: wednesdayShift.endTime,
              assignedCount: 0,
              shifts: [wednesdayShift],
            },
          ],
        },
      ],
    };
  }

  const reason = {
    eligibleShiftCount: 2,
    needCandidateCount: 3,
    decidedBy: 'fewest_eligible_shifts' as const,
  };
  const twoDayProposal = {
    ...proposal,
    additions: [
      {
        volunteerId: 'volunteer-2',
        volunteerName: 'Ada Lovelace',
        shiftRequirementId: 'requirement-role-1',
        shiftId: 'shift-1',
        reason,
      },
      {
        volunteerId: 'volunteer-2',
        volunteerName: 'Ada Lovelace',
        shiftRequirementId: 'requirement-role-2',
        shiftId: 'shift-2',
        reason,
      },
      {
        volunteerId: 'volunteer-3',
        volunteerName: 'Linus Torvalds',
        shiftRequirementId: 'requirement-role-2',
        shiftId: 'shift-2',
        reason: {
          ...reason,
          needCandidateCount: 1,
          decidedBy: 'only_candidate' as const,
        },
      },
    ],
  };

  it("groups picks by church day with each day's coverage before and after", async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();

    const sunday = within(preview).getByRole('button', {
      name: dateLabel({ day: '2026-08-02', locale: 'en' }),
    });
    const wednesday = within(preview).getByRole('button', {
      name: dateLabel({ day: '2026-08-05', locale: 'en' }),
    });
    expect(sunday).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(preview).getByText(m.builder_proposal_day_count_one()),
    ).toBeVisible();
    expect(
      within(preview).getByText(
        m.builder_proposal_day_count_many({ count: 2 }),
      ),
    ).toBeVisible();
    // Sunday: 1 of 2 places before, 2 of 2 after; Wednesday: 0 → 2 of 2.
    expect(
      within(preview).getByText(
        m.builder_proposal_coverage_change({ before: 50, after: 100 }),
      ),
    ).toBeInTheDocument();
    expect(
      within(preview).getAllByText(
        m.builder_proposal_coverage_change({ before: 0, after: 100 }),
      ),
    ).toHaveLength(1);
    // The whole Schedule: 1 of 4 → 4 of 4.
    expect(
      screen.getByText(
        m.builder_proposal_coverage_change({ before: 25, after: 100 }),
      ),
    ).toBeInTheDocument();
    expect(
      within(preview).getByText(m.builder_proposal_only_option(), {
        selector: 'td *',
      }),
    ).toBeVisible();

    await userEvent.click(wednesday);
    expect(wednesday).toHaveAttribute('aria-expanded', 'false');
    expect(
      within(screen.getByRole('tabpanel')).queryByText('Linus Torvalds'),
    ).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('tabpanel')).getByText('Ada Lovelace'),
    ).toBeVisible();
  });

  it('lists only flagged picks under Attention and jumps to a day from the strip', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    const wednesday = dateLabel({ day: '2026-08-05', locale: 'en' });

    await userEvent.click(
      within(preview).getByRole('button', { name: wednesday }),
    );
    expect(
      within(screen.getByRole('tabpanel')).queryByText('Linus Torvalds'),
    ).not.toBeInTheDocument();
    const strip = screen.getByRole('navigation', {
      name: m.builder_proposal_day_strip_label(),
    });
    await userEvent.click(
      within(strip).getByRole('button', { name: new RegExp(wednesday) }),
    );
    expect(
      within(screen.getByRole('tabpanel')).getByText('Linus Torvalds'),
    ).toBeVisible();

    await userEvent.click(
      screen.getByRole('tab', {
        name: m.builder_proposal_tab_attention({ count: 1 }),
      }),
    );
    const panel = screen.getByRole('tabpanel');
    expect(
      within(panel).getByRole('heading', {
        name: m.builder_proposal_attention_only_heading(),
      }),
    ).toBeVisible();
    expect(within(panel).getByText(/Linus Torvalds/)).toBeVisible();
    expect(within(panel).queryByText(/Ada Lovelace/)).not.toBeInTheDocument();
    expect(
      screen.getByText(m.builder_proposal_recap_only_one(), {
        exact: false,
      }),
    ).toBeInTheDocument();
  });

  it('asks before Escape throws away excluded picks', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    await userEvent.click(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    );
    await userEvent.keyboard('{Escape}');

    const confirm = await screen.findByRole('alertdialog', {
      name: m.builder_proposal_discard_confirm_title(),
    });
    await userEvent.click(
      within(confirm).getByRole('button', {
        name: m.builder_proposal_discard_confirm_keep(),
      }),
    );
    expect(screen.getByTestId('assignment-proposal-preview')).toBeVisible();
    expect(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    ).not.toBeChecked();

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_discard() }),
    );
    await userEvent.click(
      within(
        await screen.findByRole('alertdialog', {
          name: m.builder_proposal_discard_confirm_title(),
        }),
      ).getByRole('button', { name: m.builder_proposal_discard() }),
    );
    await waitFor(() =>
      expect(
        screen.queryByTestId('assignment-proposal-preview'),
      ).not.toBeInTheDocument(),
    );
  });

  it('keeps still-valid exclusions on a fresh review after a refusal', async () => {
    const getProposal = vi
      .spyOn(adminApi, 'getAssignmentProposal')
      .mockResolvedValue(twoDayProposal);
    vi.spyOn(adminApi, 'applyAssignmentProposal').mockRejectedValueOnce(
      conflict('The proposal is out of date.'),
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    await userEvent.click(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    );
    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 2, total: 3 }),
      }),
    );
    await userEvent.click(
      await screen.findByRole('button', { name: m.builder_proposal_refresh() }),
    );
    await waitFor(() => expect(getProposal).toHaveBeenCalledTimes(2));

    const fresh = await screen.findByTestId('assignment-proposal-preview');
    expect(
      within(fresh).getByRole('checkbox', { name: /Linus Torvalds/ }),
    ).not.toBeChecked();
    expect(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 2, total: 3 }),
      }),
    ).toBeEnabled();
  });

  it('gives the row controls one tab stop and moves between them with the arrow keys', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    // The dialog opens on its title a frame later; wait so it can't pull focus back.
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: m.builder_proposal_title() }),
      ).toHaveFocus(),
    );
    const boxes = within(preview).getAllByRole('checkbox');
    expect(boxes.filter((box) => box.tabIndex === 0)).toHaveLength(0);
    const whys = within(preview).getAllByRole('button', { name: /^Why / });
    // The table's one stop starts on the first day's fold button.
    expect(
      within(preview).getByRole('button', {
        name: dateLabel({ day: '2026-08-02', locale: 'en' }),
      }).tabIndex,
    ).toBe(0);
    expect(whys.map((why) => why.tabIndex)).toEqual([-1, -1, -1]);

    whys[0].focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(boxes[0]).toHaveFocus();
    // Down stops at the next day's fold button, then reaches its picks.
    await userEvent.keyboard('{ArrowDown}');
    expect(
      within(preview).getByRole('button', {
        name: dateLabel({ day: '2026-08-05', locale: 'en' }),
      }),
    ).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(boxes[1]).toHaveFocus();
    expect(boxes[1].tabIndex).toBe(0);
    expect(whys[0].tabIndex).toBe(-1);
    await userEvent.keyboard('{End}');
    expect(boxes[2]).toHaveFocus();
  });

  it('shows the review frame while the proposal loads', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockReturnValue(
      new Promise(() => {}),
    );
    renderBuilder({ data: twoDayBoard() });
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: m.builder_proposal_title(),
    });
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      m.builder_proposal_loading(),
    );
  });

  it('leads from the footer counts and from an open place to the matching list', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_recap_only_one() }),
    );
    expect(
      screen.getByRole('tab', {
        name: m.builder_proposal_tab_attention({ count: 1 }),
      }),
    ).toHaveAttribute('aria-selected', 'true');

    await userEvent.click(
      screen.getByRole('tab', {
        name: new RegExp(m.builder_proposal_tab_shifts()),
      }),
    );
    await userEvent.click(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_gap_one() }),
    );
    const wednesday = dateLabel({ day: '2026-08-05', locale: 'en' });
    await userEvent.click(
      within(preview).getByRole('button', {
        name: m.builder_proposal_gap_jump_for({
          day: wednesday,
          need: 'Greeter · Main',
        }),
      }),
    );
    expect(
      within(preview).getByRole('button', { name: wednesday }),
    ).toHaveAttribute('aria-expanded', 'true');
    expect(
      within(screen.getByRole('tabpanel')).getByText('Linus Torvalds'),
    ).toBeVisible();
  });

  it('filters the shift list by name, ignoring case and accents, or by role', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    renderBuilder({ data: twoDayBoard() });
    await openPreview();
    const filter = screen.getByRole('searchbox', {
      name: m.builder_proposal_filter_label(),
    });

    await userEvent.type(filter, 'LÍNUS');
    const panel = () => within(screen.getByRole('tabpanel'));
    await waitFor(() =>
      expect(panel().queryByText('Ada Lovelace')).not.toBeInTheDocument(),
    );
    expect(panel().getByText('Linus Torvalds')).toBeVisible();

    await userEvent.clear(filter);
    await userEvent.type(filter, 'greeter');
    await waitFor(() =>
      expect(panel().getAllByText('Ada Lovelace')).toHaveLength(2),
    );

    await userEvent.clear(filter);
    await userEvent.type(filter, 'nobody here');
    expect(
      await panel().findByText(m.builder_proposal_filter_empty()),
    ).toBeVisible();
  });

  it("excludes all of one volunteer's picks and submits them as excluded pairs", async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    const apply = vi
      .spyOn(adminApi, 'applyAssignmentProposal')
      .mockResolvedValue(outcome);
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    await userEvent.click(
      screen.getByRole('tab', {
        name: new RegExp(m.builder_proposal_tab_volunteers()),
      }),
    );
    const [busiest] = within(preview).getAllByRole('rowheader');
    expect(busiest).toHaveTextContent('Ada Lovelace');
    await userEvent.click(
      within(preview).getByRole('button', {
        name: m.builder_proposal_exclude_volunteer({ name: 'Ada Lovelace' }),
      }),
    );
    expect(
      within(preview).getByRole('button', {
        name: m.builder_proposal_include_volunteer({ name: 'Ada Lovelace' }),
      }),
    ).toBeVisible();
    // Excluded picks reopen their places.
    expect(
      screen.getByRole('tab', {
        name: new RegExp(
          m.builder_proposal_tab_gaps({ count: 2 }).replace(/[()]/g, '\\$&'),
        ),
      }),
    ).toBeVisible();

    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 1, total: 3 }),
      }),
    );

    await waitFor(() => expect(apply).toHaveBeenCalledTimes(1));
    expect(apply).toHaveBeenCalledWith(
      'cycle-1',
      {
        applicationKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
        reviewToken: 'review-token-1',
        additions: [
          {
            shiftRequirementId: 'requirement-role-1',
            volunteerId: 'volunteer-2',
          },
          {
            shiftRequirementId: 'requirement-role-2',
            volunteerId: 'volunteer-2',
          },
          {
            shiftRequirementId: 'requirement-role-2',
            volunteerId: 'volunteer-3',
          },
        ],
        excludedAdditions: [
          {
            shiftRequirementId: 'requirement-role-1',
            volunteerId: 'volunteer-2',
          },
          {
            shiftRequirementId: 'requirement-role-2',
            volunteerId: 'volunteer-2',
          },
        ],
      },
      { ministryId: 'ministry-1' },
    );
  });

  it('retries an unconfirmed Apply with the same selection and key', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockResolvedValue(
      twoDayProposal,
    );
    const apply = vi
      .spyOn(adminApi, 'applyAssignmentProposal')
      .mockRejectedValueOnce(new AxiosError('Network Error', 'ERR_NETWORK'))
      .mockResolvedValueOnce(outcome);
    renderBuilder({ data: twoDayBoard() });
    const preview = await openPreview();
    await userEvent.click(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    );
    await userEvent.click(
      screen.getByRole('button', {
        name: m.builder_proposal_apply_count({ selected: 2, total: 3 }),
      }),
    );
    // Unanswered: the selection is frozen until the retry settles it.
    await screen.findByRole('button', {
      name: m.builder_proposal_apply_retry(),
    });
    expect(
      within(preview).getByRole('checkbox', { name: /Linus Torvalds/ }),
    ).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_apply_retry() }),
    );
    await waitFor(() => expect(apply).toHaveBeenCalledTimes(2));
    const [[, first], [, retry]] = apply.mock.calls;
    expect(retry).toEqual(first);
    expect(first?.excludedAdditions).toEqual([
      { shiftRequirementId: 'requirement-role-2', volunteerId: 'volunteer-3' },
    ]);
  });

  it('reports a failed proposal', async () => {
    vi.spyOn(adminApi, 'getAssignmentProposal').mockRejectedValue(
      new Error('offline'),
    );
    renderBuilder({ data: boardData({}) });

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(m.builder_proposal_error()),
    );
    expect(
      screen.queryByTestId('assignment-proposal-preview'),
    ).not.toBeInTheDocument();
  });

  it('says nothing when a proposal fails after the leader closed it', async () => {
    let fail: (error: Error) => void = () => {};
    vi.spyOn(adminApi, 'getAssignmentProposal').mockReturnValue(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );
    renderBuilder({ data: boardData({}) });

    await userEvent.click(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    );
    await screen.findByRole('dialog', { name: m.builder_proposal_title() });
    await userEvent.keyboard('{Escape}');
    fail(new Error('offline'));

    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: m.builder_proposal_title() }),
      ).not.toBeInTheDocument(),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('is hidden once the Schedule is published', () => {
    renderBuilder({ data: boardData({ state: 'published' }) });

    expect(
      screen.queryByRole('button', { name: m.builder_proposal_open() }),
    ).not.toBeInTheDocument();
  });

  it('is disabled with the availability reason before availability is requested', async () => {
    const getProposal = vi.spyOn(adminApi, 'getAssignmentProposal');
    renderBuilder({ data: boardData({ state: 'preparing' }) });

    const button = screen.getByRole('button', {
      name: m.builder_proposal_open(),
    });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAccessibleDescription(
      m.builder_proposal_disabled_no_availability(),
    );
    await userEvent.click(button);
    expect(toast.info).toHaveBeenCalledWith(
      m.builder_proposal_disabled_no_availability(),
    );
    expect(getProposal).not.toHaveBeenCalled();
  });

  it('stays enabled while an event can be published', () => {
    renderBuilder({ data: boardData({}) });

    expect(
      screen.getByRole('button', { name: m.builder_proposal_open() }),
    ).not.toHaveAttribute('aria-disabled');
  });
});

describe('Swap requests on the board', () => {
  const request: LeaderSwapRequest = {
    id: 'request-1',
    assignmentId: 'assignment-1',
    volunteerName: 'Grace Hopper',
    eventTitle: 'Sunday Gathering',
    roleName: 'Greeter',
    sectorName: 'Main',
    startsAt: '2026-08-02T09:00:00.000Z',
    endsAt: '2026-08-02T11:00:00.000Z',
    note: 'Family trip that weekend',
    raisedAt: '2026-08-01T10:00:00.000Z',
    status: 'open',
  };
  const data = boardData({ state: 'published' });
  const soon = () =>
    startsIn({ startTime: request.startsAt, timeZone: 'UTC' }) ?? '';

  it('offers no change on a locked board, and reads the request only', async () => {
    Object.assign(boardAccess, {
      changesSchedule: false,
      changesAvailability: false,
      resolvesSwaps: false,
    });
    try {
      renderBuilder({
        data,
        swapRequests: [request],
        selectedSwapRequestId: request.id,
        onSelectSwapRequest: vi.fn(),
      });
      expect(
        await screen.findByTestId('swap-request-balloon'),
      ).toHaveTextContent('Family trip that weekend');
      for (const name of [
        m.swap_board_keep_action({ name: 'Grace' }),
        m.swap_board_cover_action({ name: 'Grace' }),
        m.swap_board_mark(),
        m.builder_ui_add(),
        m.builder_proposal_open(),
        m.builder_ui_publish(),
      ])
        expect(screen.queryByRole('button', { name, hidden: true })).toBeNull();
      expect(screen.queryByTestId('volunteer-pool')).toBeNull();
    } finally {
      Object.assign(boardAccess, {
        changesSchedule: true,
        changesAvailability: true,
        resolvesSwaps: true,
      });
    }
  });

  it('keeps context-only consumers quiet on unrelated renders and updates them for swap changes', () => {
    const requests = [request];
    const onSelectSwapRequest = vi.fn();
    const mutateAsync = vi.fn();
    const mutation = { isPending: false, mutateAsync };
    const renderTree = (swapRequests: LeaderSwapRequest[]) => (
      <CycleBuilder
        data={data}
        selectedDates={[]}
        onSelectedDatesChange={vi.fn()}
        cycleId="cycle-1"
        ministryId="ministry-1"
        createAssignment={mutation}
        deleteAssignment={mutation}
        reassignAssignment={mutation}
        swapRequests={swapRequests}
        onSelectSwapRequest={onSelectSwapRequest}
      />
    );
    swapContextConsumer.mockClear();
    const { rerender } = renderWithProviders(renderTree(requests));
    const count = swapContextConsumer.mock.calls.length;
    expect(count).toBeGreaterThan(0);
    expect(
      swapContextConsumer.mock.lastCall?.[0].openRequestByAssignment.get(
        'assignment-1',
      )?.id,
    ).toBe('request-1');
    rerender(renderTree(requests));
    expect(swapContextConsumer).toHaveBeenCalledTimes(count);
    // The request left the server's open list.
    rerender(renderTree([]));
    expect(swapContextConsumer).toHaveBeenCalledTimes(count + 1);
    expect(
      swapContextConsumer.mock.lastCall?.[0].openRequestByAssignment.has(
        'assignment-1',
      ),
    ).toBe(false);
  });

  it("re-renders no cell or chip while a request's balloon opens and moves step", async () => {
    const mutation = { isPending: false, mutateAsync: vi.fn() };
    const renderTree = (selectedSwapRequestId?: string) => (
      <CycleBuilder
        data={data}
        selectedDates={[]}
        onSelectedDatesChange={vi.fn()}
        cycleId="cycle-1"
        ministryId="ministry-1"
        createAssignment={mutation}
        deleteAssignment={mutation}
        reassignAssignment={mutation}
        swapRequests={[request]}
        selectedSwapRequestId={selectedSwapRequestId}
        onSelectSwapRequest={vi.fn()}
      />
    );
    const { rerender } = renderWithProviders(renderTree());
    expect(screen.getByTestId('assignment-chip')).toBeVisible();
    const roleButtons = vi.spyOn(cellParts, 'RoleFocusButton');
    const chips = vi.spyOn(assignmentChip, 'AssignmentChip');
    roleButtons.mockClear();
    chips.mockClear();

    rerender(renderTree('request-1'));
    await waitForDialogFocus();
    await userEvent.click(
      await screen.findByRole('button', {
        name: m.swap_board_keep_action({ name: 'Grace' }),
      }),
    );

    expect(
      screen.getByLabelText(m.swap_board_message_label({ name: 'Grace' })),
    ).toBeVisible();
    expect(roleButtons).not.toHaveBeenCalled();
    expect(chips).not.toHaveBeenCalled();
  });

  it('tags an open request right after the name, in the warning tone, and opens it from the tag', async () => {
    const onSelectSwapRequest = vi.fn();
    renderBuilder({ data, swapRequests: [request], onSelectSwapRequest });

    const tag = screen.getByRole('button', {
      name: m.swap_board_tag_label({ name: 'Grace Hopper', soon: soon() }),
    });
    expect(tag).toHaveTextContent(m.swap_board_tag({ soon: soon() }));
    expect(tag).toHaveClass('whitespace-nowrap', 'text-xs');
    expect(tag.className).toMatch(/meter-warning/);
    await userEvent.click(tag);

    expect(onSelectSwapRequest).toHaveBeenCalledWith('request-1');
  });

  it('draws the tag as the right segment of the name chip, two buttons under one outline', async () => {
    const onSelectSwapRequest = vi.fn();
    renderBuilder({ data, swapRequests: [request], onSelectSwapRequest });

    const split = screen.getByRole('group', { name: 'Grace Hopper' });
    expect(split).toHaveAttribute('data-testid', 'assignment-split-chip');
    expect(split).toHaveClass(
      'assignment-split-chip',
      'border',
      'radius-control',
    );
    expect(
      within(split)
        .getAllByRole('button')
        .map((button) => button.dataset.testid),
    ).toEqual(['assignment-chip', 'swap-request-tag']);
    const chip = within(split).getByTestId('assignment-chip');
    const tag = within(split).getByTestId('swap-request-tag');
    expect(chip).not.toContainElement(tag);
    expect(tag).toHaveClass('meter-warning-tint');
    expect(tag).not.toHaveClass('border');
    expect(
      within(screen.getByTestId('cycle-assignment-assignment-1')).getByRole(
        'group',
      ),
    ).toBe(split);

    await userEvent.click(tag);
    expect(onSelectSwapRequest).toHaveBeenCalledWith('request-1');

    await userEvent.click(chip);
    expect(await screen.findByTestId('assignment-picker')).toBeVisible();
  });

  it('keeps a chip without an open request a plain chip', () => {
    renderBuilder({ data, swapRequests: [] });

    expect(screen.queryByTestId('assignment-split-chip')).toBeNull();
    expect(screen.getByTestId('assignment-chip').parentElement).toBe(
      screen.getByTestId('cycle-assignment-assignment-1'),
    );
  });

  it('says who is looking on the tag and in its accessible name', () => {
    renderBuilder({
      data,
      swapRequests: [
        {
          ...request,
          looking: {
            name: 'Carlos Lima',
            isMine: false,
            since: '2026-08-01T11:00:00.000Z',
            shared: false,
          },
        },
      ],
    });

    const tag = screen.getByTestId('swap-request-tag');
    expect(tag).toHaveAccessibleName(
      m.swap_board_tag_label_other({
        name: 'Grace Hopper',
        soon: soon(),
        looker: 'Carlos Lima',
      }),
    );
    expect(tag).toHaveTextContent('Carlos Lima');
  });

  it('names a looking leader who deleted their account as Conta excluída', () => {
    renderBuilder({
      data,
      swapRequests: [
        {
          ...request,
          looking: {
            name: null,
            isMine: false,
            since: '2026-08-01T11:00:00.000Z',
            shared: false,
          },
        },
      ],
    });

    const tag = screen.getByTestId('swap-request-tag');
    expect(tag).toHaveAccessibleName(
      m.swap_board_tag_label_other({
        name: 'Grace Hopper',
        soon: soon(),
        looker: m.person_deleted_account(),
      }),
    );
    expect(tag).toHaveTextContent(m.person_deleted_account());
    expect(tag).not.toHaveTextContent('null');
  });

  it('reads an outcome covered and resolved by People who deleted their accounts', async () => {
    vi.spyOn(adminApi, 'getMinistrySwapRequest').mockResolvedValue({
      ...request,
      status: 'covered',
      shiftId: 'shift-gone',
      roleId: 'role-1',
      sectorId: 'sector-1',
      coveredBy: null,
      resolvedBy: null,
      resolvedAt: '2026-08-01T11:00:00.000Z',
    } as never);
    renderBuilder({
      data,
      swapRequests: [],
      selectedSwapRequestId: 'request-1',
      onSelectSwapRequest: vi.fn(),
    });

    const outcome = await screen.findByTestId('swap-request-outcome');
    const deleted = m.person_deleted_account();
    // Covered, not left open: someone took the place.
    expect(
      within(outcome).getByText(
        m.swap_board_outcome_covered({ name: deleted }),
      ),
    ).toBeVisible();
    expect(
      within(outcome).queryByText(m.swap_board_outcome_left_open()),
    ).toBeNull();
    // The covered line and the "by" line both name the deleted account.
    expect(within(outcome).getAllByText(new RegExp(deleted))).toHaveLength(2);
    expect(outcome).not.toHaveTextContent('null');
  });

  describe('Manter', () => {
    const KEPT_WINDOW = {
      undoKey: 'undo-1',
      endsAt: '2099-01-01T00:00:10.000Z',
    };
    const keepWith = (implementation: () => Promise<unknown>) =>
      vi
        .spyOn(adminApi, 'keepSwapRequest')
        .mockImplementation(implementation as never);
    const openKeepStep = async () => {
      await userEvent.click(
        await screen.findByRole('button', {
          name: m.swap_board_keep_action({ name: 'Grace' }),
        }),
      );
      return screen.getByLabelText(
        m.swap_board_message_label({ name: 'Grace' }),
      );
    };

    it('sends the trimmed message, then closes with a toast', async () => {
      const keep = keepWith(() => Promise.resolve(KEPT_WINDOW));
      const onSelectSwapRequest = vi.fn();
      renderBuilder({
        data,
        swapRequests: [request],
        selectedSwapRequestId: 'request-1',
        onSelectSwapRequest,
      });
      // The balloon opens already selected; its initial focus lands a frame later.
      await waitForDialogFocus();

      await userEvent.type(await openKeepStep(), '  Stay with us  ');
      expect(
        screen.getByText(m.swap_board_keep_body({ name: 'Grace' })),
      ).toBeVisible();
      const keepButtons = screen.getAllByRole('button', {
        name: m.swap_board_keep_action({ name: 'Grace' }),
      });
      await userEvent.click(keepButtons[keepButtons.length - 1] as HTMLElement);

      await waitFor(() =>
        expect(onSelectSwapRequest).toHaveBeenCalledWith(undefined),
      );
      expect(keep).toHaveBeenCalledWith('ministry-1', 'request-1', {
        reply: 'Stay with us',
      });
      expect(toast.success).toHaveBeenCalledWith(
        m.swap_board_kept_toast({ name: 'Grace' }),
        expect.objectContaining({
          action: expect.objectContaining({ label: m.undo_toast_action() }),
        }),
      );
    });

    it('keeps the message when going back and forth, and sends none when blank', async () => {
      const keep = keepWith(() => Promise.resolve(KEPT_WINDOW));
      renderBuilder({
        data,
        swapRequests: [request],
        selectedSwapRequestId: 'request-1',
      });
      // The balloon opens already selected; its initial focus lands a frame later.
      await waitForDialogFocus();

      await userEvent.type(await openKeepStep(), 'Draft');
      await userEvent.click(
        screen.getByRole('button', { name: m.swap_board_back() }),
      );
      expect(await openKeepStep()).toHaveValue('Draft');
      await userEvent.clear(
        screen.getByLabelText(m.swap_board_message_label({ name: 'Grace' })),
      );
      await userEvent.type(
        screen.getByLabelText(m.swap_board_message_label({ name: 'Grace' })),
        '   ',
      );
      const keepButtons = screen.getAllByRole('button', {
        name: m.swap_board_keep_action({ name: 'Grace' }),
      });
      await userEvent.click(keepButtons[keepButtons.length - 1] as HTMLElement);

      await waitFor(() =>
        expect(keep).toHaveBeenCalledWith('ministry-1', 'request-1', {
          reply: undefined,
        }),
      );
    });

    it('types the message without re-rendering the board', async () => {
      renderBuilder({
        data,
        swapRequests: [request],
        selectedSwapRequestId: 'request-1',
      });
      // The balloon opens already selected; its initial focus lands a frame later.
      await waitForDialogFocus();
      const message = await openKeepStep();
      swapContextConsumer.mockClear();

      await userEvent.type(message, 'Stay');

      expect(message).toHaveValue('Stay');
      expect(swapContextConsumer).not.toHaveBeenCalled();
    });

    it('shows the outcome read-only when Manter answers 409 because it was resolved meanwhile', async () => {
      keepWith(() =>
        Promise.reject(
          new AxiosError('conflict', '409', undefined, undefined, {
            status: 409,
            data: {},
            statusText: 'Conflict',
            headers: {},
            config: { headers: new AxiosHeaders() },
          }),
        ),
      );
      const read = vi
        .spyOn(adminApi, 'getMinistrySwapRequest')
        .mockResolvedValue({
          ...request,
          status: 'covered',
          shiftId: 'shift-gone',
          roleId: 'role-1',
          sectorId: 'sector-1',
          resolvedBy: 'Carlos Lima',
          resolvedAt: '2026-08-01T11:00:00.000Z',
        } as never);
      const onSelectSwapRequest = vi.fn();
      renderBuilder({
        data,
        swapRequests: [request],
        selectedSwapRequestId: 'request-1',
        onSelectSwapRequest,
      });
      // The balloon opens already selected; its initial focus lands a frame later.
      await waitForDialogFocus();

      await openKeepStep();
      const keepButtons = screen.getAllByRole('button', {
        name: m.swap_board_keep_action({ name: 'Grace' }),
      });
      await userEvent.click(keepButtons[keepButtons.length - 1] as HTMLElement);

      const outcome = await screen.findByTestId('swap-request-outcome');
      expect(read).toHaveBeenCalledWith('ministry-1', 'request-1');
      expect(
        within(outcome).getByText(m.swap_board_outcome_left_open()),
      ).toBeVisible();
      expect(onSelectSwapRequest).not.toHaveBeenCalledWith(undefined);
      expect(toast.error).not.toHaveBeenCalled();
      expect(
        screen.queryByText(m.swap_board_keep_error()),
      ).not.toBeInTheDocument();
    });
  });
});

describe('Board stability', () => {
  it("keeps a chip's picker open when the refetch brings its reassigned spot under a new id", async () => {
    const data = boardData({});
    const { rerender } = renderWithProviders(
      <CycleBuilder
        data={data}
        selectedDates={[]}
        onSelectedDatesChange={vi.fn()}
        cycleId="cycle-1"
        ministryId="ministry-1"
        cycleStartDate="2026-08-01"
        cycleEndDate="2026-08-31"
        createAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        deleteAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        reassignAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        moveAssignment={{ isPending: false, mutateAsync: vi.fn() }}
      />,
    );
    await userEvent.click(screen.getByTestId('assignment-chip'));
    expect(await screen.findByTestId('assignment-picker')).toBeVisible();

    // A reassign replaces the Assignment: the server's row for the same spot has a new id.
    const replaced = { ...existingAssignment, id: 'assignment-2' };
    const refetched = structuredClone(data);
    refetched.assignments = [replaced];
    refetched.events[0].eventTimeBlocks[0].shifts[0].assignments = [replaced];
    rerender(
      <CycleBuilder
        data={refetched}
        selectedDates={[]}
        onSelectedDatesChange={vi.fn()}
        cycleId="cycle-1"
        ministryId="ministry-1"
        cycleStartDate="2026-08-01"
        cycleEndDate="2026-08-31"
        createAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        deleteAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        reassignAssignment={{ isPending: false, mutateAsync: vi.fn() }}
        moveAssignment={{ isPending: false, mutateAsync: vi.fn() }}
      />,
    );

    expect(screen.getByTestId('cycle-assignment-assignment-2')).toBeVisible();
    expect(screen.getByTestId('assignment-picker')).toBeVisible();
  });
  it("mounts a picker's popover only while it is open", async () => {
    const contents = vi.spyOn(popover, 'PopoverContent');
    const pickerContents = () =>
      contents.mock.calls.filter(
        ([props]) =>
          (props as Record<string, unknown>)['data-testid'] ===
          'assignment-picker',
      );
    renderBuilder({ data: boardData({}) });
    expect(screen.getByTestId('assignment-chip')).toBeVisible();
    expect(pickerContents()).toEqual([]);

    await userEvent.click(screen.getByTestId('assignment-chip'));

    expect(await screen.findByTestId('assignment-picker')).toBeVisible();
    expect(pickerContents().length).toBeGreaterThan(0);
  });
  it('re-renders only the picked cell when a chip opens its picker', async () => {
    const data = boardData({});
    const shift = data.events[0].eventTimeBlocks[0].shifts[0];
    shift.requirements.push({
      id: 'side',
      roleId: 'role-1',
      sectorName: 'Side',
      peopleNeeded: 1,
    });
    const sideAssignment = {
      ...existingAssignment,
      id: 'assignment-side',
      volunteerId: 'volunteer-2',
      volunteerName: 'Ada Lovelace',
      shiftRequirementId: 'side',
    };
    shift.assignments.push(sideAssignment);
    data.assignments.push(sideAssignment);
    const roleButtons = vi.spyOn(cellParts, 'RoleFocusButton');
    const chips = vi.spyOn(assignmentChip, 'AssignmentChip');
    renderBuilder({ data });
    roleButtons.mockClear();
    chips.mockClear();
    droppableRenders.mockClear();

    await userEvent.click(
      within(
        screen.getByTestId('cycle-requirement-requirement-role-1'),
      ).getByTestId('assignment-chip'),
    );
    await screen.findByTestId('assignment-picker');

    expect(
      new Set(
        roleButtons.mock.calls.map(([props]) => props.shiftRequirementId),
      ),
    ).toEqual(new Set(['requirement-role-1']));
    expect(
      new Set(chips.mock.calls.map(([props]) => props.volunteerName)),
    ).toEqual(new Set(['Grace Hopper']));
    expect(
      droppableRenders.mock.calls.filter(([id]) =>
        ['cycle-requirement:side', 'cycle-assignment:assignment-side'].includes(
          id,
        ),
      ),
    ).toEqual([]);
  });
});
