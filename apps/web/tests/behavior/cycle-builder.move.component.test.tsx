import { overwriteGetLocale } from '@church/i18n/runtime';
import { parseInstant, setTestClock } from '@lunalabs/time';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CycleBuilderMatrix } from '@/features/scheduling/components/builder/board/cycle-builder-matrix';
import type {
  CycleBuilderAssignment,
  CycleBuilderData,
} from '@/features/scheduling/hooks/use-cycle-builder';
import { renderWithProviders } from '@/tests/setup/render';

const requirement = (id: string, roleId: string) => ({
  id,
  roleId,
  sectorName: id,
  peopleNeeded: 1,
});

const assignment = (id: string, slot: string): CycleBuilderAssignment => ({
  id,
  churchId: 'church-1',
  eventTimeBlockId: 'block-1',
  shiftId: 'shift-1',
  volunteerId: id,
  roleId: 'greeter',
  shiftRequirementId: slot,
  status: 'pending',
  assignedAt: '2026-08-01T09:00:00.000Z',
  lateMark: false,
  volunteerName: id,
});

const assignments = [assignment('Ada', 'own'), assignment('Bob', 'full')];

const shift = (
  shiftId: string,
  requirements: ReturnType<typeof requirement>[],
) => ({
  shiftId,
  eventTimeBlockId: 'block-1',
  startTime: '2026-08-02T09:00:00.000Z',
  endTime: '2026-08-02T11:00:00.000Z',
  cancelled: false,
  peopleNeeded: requirements.length,
  assignedCount: 0,
  requirements,
  assignments: shiftId === 'shift-1' ? assignments : [],
  eligibleVolunteerCount: 0,
  eligibleVolunteers: [],
});

const data: CycleBuilderData = {
  assignments,
  roles: [
    { id: 'greeter', name: 'Greeter' },
    { id: 'usher', name: 'Usher' },
  ],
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
      peopleNeeded: 5,
      assignedCount: 2,
      eventTimeBlockCount: 1,
      eventTimeBlocks: [
        {
          eventTimeBlockId: 'block-1',
          label: 'Morning service',
          startTime: '2026-08-02T09:00:00.000Z',
          endTime: '2026-08-02T11:00:00.000Z',
          cancelled: false,
          included: true,
          peopleNeeded: 5,
          assignedCount: 2,
          shiftCount: 2,
          shifts: [
            shift('shift-1', [
              requirement('own', 'greeter'),
              requirement('full', 'greeter'),
              requirement('free', 'greeter'),
              requirement('other-role', 'usher'),
            ]),
            shift('shift-2', [requirement('other-shift', 'greeter')]),
          ],
        },
      ],
    },
  ],
};

// jsdom measures nothing, so each slot gets its own row to be hit by the drag.
const slots = ['own', 'full', 'free', 'other-role', 'other-shift'];
const rowOf = (element: Element) => {
  const cell = element.closest('[data-testid^="cycle-requirement-"]');
  return slots.indexOf(
    cell?.getAttribute('data-testid')?.replace('cycle-requirement-', '') ?? '',
  );
};

beforeEach(() => {
  window.localStorage.clear();
  overwriteGetLocale(() => 'en');
  setTestClock({
    instant: parseInstant({ value: '2026-08-01T00:00:00.000Z' }),
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function measure(this: Element) {
      const row = rowOf(this);
      if (row >= 0) return new DOMRect(0, row * 100, 100, 90);
      // dnd-kit's drag overlay sizes itself by inline style, and is what collides.
      const { left, top, width, height } = (this as HTMLElement).style;
      return new DOMRect(
        ...[left, top, width, height].map(
          (value) => Number.parseFloat(value) || 0,
        ),
      );
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function dropAdaOn(slot: string) {
  const onMoveAssignment = vi.fn();
  const onMoveRefused = vi.fn();
  renderWithProviders(
    <CycleBuilderMatrix
      data={data}
      selectedDates={[]}
      onSelectedDatesChange={vi.fn()}
      onSelectVolunteer={vi.fn()}
      onSelectAssignment={vi.fn()}
      onRemoveAssignment={vi.fn()}
      onMoveAssignment={onMoveAssignment}
      onMoveRefused={onMoveRefused}
    />,
  );
  const grip = within(screen.getByTestId('cycle-requirement-own')).getByRole(
    'button',
    { name: /Ada/, description: /draggable/i },
  );
  const at = (row: number) => ({
    clientX: 50,
    clientY: row * 100 + 45,
    button: 0,
    isPrimary: true,
  });
  const step = () => act(() => new Promise((done) => setTimeout(done, 20)));
  fireEvent.pointerDown(grip, at(0));
  // The first move starts the drag; the second carries it to the slot.
  fireEvent.pointerMove(document, { ...at(0), clientX: 60 });
  await step();
  fireEvent.pointerMove(document, at(slots.indexOf(slot)));
  await step();
  fireEvent.pointerUp(document, at(slots.indexOf(slot)));
  await step();
  return { onMoveAssignment, onMoveRefused };
}

describe('dropping a dragged name on the schedule board', () => {
  it.each([
    ['full', 'This role is already full at this time'],
    ['other-role', 'You can only move to the same role at the same time'],
    ['other-shift', 'You can only move to the same role at the same time'],
  ])('moves nothing and says why on the %s slot', async (slot, sentence) => {
    const { onMoveAssignment, onMoveRefused } = await dropAdaOn(slot);

    expect(onMoveRefused).toHaveBeenCalledExactlyOnceWith(sentence);
    expect(onMoveAssignment).not.toHaveBeenCalled();
    expect(document.body).not.toHaveTextContent('Draggable item');
  });

  it('stays silent on its own slot', async () => {
    const { onMoveAssignment, onMoveRefused } = await dropAdaOn('own');

    expect(onMoveRefused).not.toHaveBeenCalled();
    expect(onMoveAssignment).not.toHaveBeenCalled();
  });

  it('moves to a free slot of the same role in the same shift', async () => {
    const { onMoveAssignment, onMoveRefused } = await dropAdaOn('free');

    expect(onMoveAssignment).toHaveBeenCalledExactlyOnceWith({
      assignmentId: 'Ada',
      shiftRequirementId: 'free',
    });
    expect(onMoveRefused).not.toHaveBeenCalled();
    expect(document.body).not.toHaveTextContent('Draggable item');
  });
});
