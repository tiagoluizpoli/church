import { m } from '@church/i18n/messages';
import type { Instant } from '@lunalabs/time';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CycleDeleteDialog } from '@/features/core/calendar/components/planning-admin/cycle-delete-dialog';
import { CycleOpenAction } from '@/features/core/calendar/components/planning-admin/cycle-open-dialog';
import { EventCancelDialog } from '@/features/core/calendar/components/planning-admin/event-cancel-dialog';
import { EventDeleteButton } from '@/features/core/calendar/components/planning-admin/event-delete-button';
import { EventEditPreview } from '@/features/core/calendar/components/planning-admin/event-edit-preview';
import { EventMovePreview } from '@/features/core/calendar/components/planning-admin/event-move-preview';
import { TemplateBlockRemovalDialog } from '@/features/core/calendar/components/planning-admin/template-block-removal-dialog';
import { TemplateDeleteDialog } from '@/features/core/calendar/components/planning-admin/template-delete-dialog';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderWithProviders } from '@/tests/setup/render';

const church = vi.hoisted(() => ({ schedulingOff: true }));
const api = vi.hoisted(() => ({
  getCycleOpenSummary: vi.fn(),
  openCycle: vi.fn(),
  previewPlanningEventMove: vi.fn(),
  movePlanningEvent: vi.fn(),
  previewPlanningEventEdit: vi.fn(),
  editPlanningEvent: vi.fn(),
  previewPlanningEventCancellation: vi.fn(),
  cancelPlanningEvent: vi.fn(),
  getEventTemplateUsage: vi.fn(),
}));

vi.mock('@/utils/api-instances', () => ({ adminApi: api }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: () =>
    callerCapabilitiesState({ isChurchAdmin: true, ...church }),
}));

/** Nothing of Scheduling's is named: no volunteer, clash, Schedule or Assignment. */
const SCHEDULING_WORDS =
  /volunt[aá]ri|volunteer|conflit|clash|escala|schedul(?!ed for)|assignment|turno|shift|pré-preench|pre-fill|avisad|told|líder|leader/i;

const START = '2026-10-18T12:00:00.000Z' as Instant;
const END = '2026-10-18T15:00:00.000Z' as Instant;
const bounds = { start: START, end: END };
const moved = {
  event: { previous: bounds, proposed: bounds },
  eventTimeBlocks: [
    {
      id: 'block-1',
      label: 'Culto',
      change: 'kept',
      moved: true,
      previous: bounds,
      proposed: bounds,
    },
  ],
  clashes: [],
};
const BLOCKS = [
  {
    eventTimeBlockId: 'block-1',
    label: 'Culto',
    startTime: START,
    endTime: END,
    status: 'active' as const,
    isHidden: false,
    isOnlyEventTimeBlockInEvent: false,
  },
];

function impact(peopleAssignedNotTold: boolean) {
  return {
    scope: { kind: 'event' },
    eventId: 'event-1',
    eventTitle: 'Domingo',
    ...bounds,
    volunteerCount: 0,
    ministryCount: 0,
    ministries: [],
    openSwapRequestCount: 0,
    peopleAssignedNotTold,
  };
}

const button = (name: string) => screen.getByRole('button', { name });

beforeEach(() => {
  vi.resetAllMocks();
  church.schedulingOff = true;
  api.getCycleOpenSummary.mockResolvedValue({
    eventCount: 3,
    prefilledMinistryCount: 0,
  });
  api.previewPlanningEventMove.mockResolvedValue(moved);
  api.movePlanningEvent.mockResolvedValue({ event: bounds, withdrawn: [] });
  api.previewPlanningEventEdit.mockResolvedValue(moved);
  api.editPlanningEvent.mockResolvedValue({ event: bounds, withdrawn: [] });
  api.getEventTemplateUsage.mockResolvedValue({
    templateId: 'template-1',
    ministryCount: 2,
    blocks: [],
  });
});

describe('opening a Cycle while Scheduling is off', () => {
  async function open() {
    const user = userEvent.setup();
    renderWithProviders(
      <CycleOpenAction cycleId="c-1" cycleName="Outubro" eventCount={3} />,
    );
    await user.click(button(m.cycle_review_open()));
    return user;
  }

  it('counts the Events alone, says nobody is told, and still opens', async () => {
    const user = await open();

    const dialog = await screen.findByRole('alertdialog');
    expect(
      await within(dialog).findByText(m.cycle_open_events_other({ count: 3 })),
    ).toBeVisible();
    expect(dialog).toHaveTextContent(
      m.cycle_open_irreversible_scheduling_off(),
    );
    expect(dialog).not.toHaveTextContent(SCHEDULING_WORDS);

    await user.click(screen.getByTestId('confirm-cycle-open-button'));
    expect(api.openCycle).toHaveBeenCalledWith('c-1');
  });

  it.each([
    [true, 'Abrir Outubro?', 'Ciclo aberto'],
    [
      false,
      'Abrir Outubro para os ministérios?',
      'Ciclo aberto para os ministérios',
    ],
  ])('asks and confirms (off: %s) as %s', async (off, title, done) => {
    church.schedulingOff = off;
    const user = await open();

    const dialog = await screen.findByRole('alertdialog', { name: title });
    await within(dialog).findByText(m.cycle_open_events_other({ count: 3 }));
    await user.click(screen.getByTestId('confirm-cycle-open-button'));

    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith(done));
  });

  it('counts only the Events while it loads', async () => {
    api.getCycleOpenSummary.mockReturnValue(new Promise(() => {}));
    await open();

    expect(
      await screen.findByRole('status', {
        name: m.cycle_open_summary_loading_scheduling_off(),
      }),
    ).toBeInTheDocument();
  });
});

describe('deleting from a Draft Cycle', () => {
  it.each([
    [
      true,
      'Isso exclui permanentemente "Domingo" e seus horários. O ciclo ainda não foi aberto, então ninguém é notificado.',
    ],
    [
      false,
      'Isso exclui permanentemente "Domingo", seus horários e a escala em rascunho. O ciclo ainda não foi aberto, então ninguém é notificado.',
    ],
  ])('an Event (off: %s)', async (off, text) => {
    church.schedulingOff = off;
    const user = userEvent.setup();
    renderWithProviders(
      <EventDeleteButton cycleId="c-1" eventId="event-1" title="Domingo" />,
    );
    await user.click(screen.getByTestId('event-delete-open'));

    expect(await screen.findByText(text)).toBeVisible();
  });

  it.each([
    [
      true,
      'Isso exclui definitivamente o ciclo em rascunho e tudo o que foi planejado nele. Os modelos de evento e os ministérios não são afetados, e ninguém é notificado.',
      '2 eventos serão excluídos, com seus horários.',
    ],
    [
      false,
      'Isso exclui definitivamente o ciclo em rascunho e tudo o que foi planejado nele. Os modelos de evento, os ministérios e os horários em que eles servem não são afetados, e ninguém é notificado.',
      '2 eventos serão excluídos, com seus horários e a participação dos ministérios.',
    ],
  ])('the Cycle (off: %s)', async (off, text, count) => {
    church.schedulingOff = off;
    renderWithProviders(
      <CycleDeleteDialog
        cycleId="c-1"
        cycleName="Outubro"
        eventCount={2}
        onClose={vi.fn()}
        onDeleted={vi.fn()}
      />,
    );

    expect(await screen.findByText(text)).toBeVisible();
    expect(screen.getByText(count)).toBeVisible();
  });
});

describe('moving an Event while Scheduling is off', () => {
  it('previews and moves with no word on clashes or withdrawals', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <EventMovePreview
        cycleId="c-1"
        eventId="event-1"
        title="Domingo"
        start={START}
      />,
    );
    await user.click(
      button(m.event_move_preview_action_label({ title: 'Domingo' })),
    );
    await waitForDialogFocus();
    const dialog = screen.getByRole('dialog');

    await user.click(button(m.event_move_preview_run()));
    expect(await screen.findByTestId('move-preview-result')).toBeVisible();
    expect(dialog).not.toHaveTextContent(SCHEDULING_WORDS);

    await user.click(button(m.event_move_confirm()));
    expect(await screen.findByTestId('move-result')).toHaveTextContent(
      /^Alterado para [^.]+\.$/,
    );
    expect(dialog).not.toHaveTextContent(SCHEDULING_WORDS);
    expect(api.movePlanningEvent).toHaveBeenCalledOnce();
  });
});

describe('editing an Event while Scheduling is off', () => {
  it('previews and edits with no word on clashes or withdrawals', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <EventEditPreview
        cycleId="c-1"
        eventId="event-1"
        title="Domingo"
        start={START}
        end={END}
        eventTimeBlocks={BLOCKS}
      />,
    );
    await user.click(
      button(m.event_edit_preview_action_label({ title: 'Domingo' })),
    );
    await waitForDialogFocus();
    const dialog = screen.getByRole('dialog');

    await user.type(
      screen.getByLabelText(m.event_edit_preview_block_label({ position: 1 })),
      ' 2',
    );
    await user.click(button(m.event_edit_preview_run()));
    expect(await screen.findByTestId('edit-preview-result')).toBeVisible();
    expect(dialog).not.toHaveTextContent(SCHEDULING_WORDS);

    await user.click(button(m.event_edit_confirm()));
    expect(await screen.findByTestId('edit-result')).toHaveTextContent(
      /^Editado para [^.]+\.$/,
    );
    expect(dialog).not.toHaveTextContent(SCHEDULING_WORDS);
    expect(api.editPlanningEvent).toHaveBeenCalledOnce();
  });
});

describe('an edit that drops a block with people assigned', () => {
  it.each([
    true,
    false,
  ])("shows today's text, the server's (off: %s)", async (schedulingOff) => {
    church.schedulingOff = schedulingOff;
    api.previewPlanningEventEdit.mockRejectedValue(
      new AxiosError('refused', '409', undefined, undefined, {
        status: 409,
        data: {
          error: 'STAFFED_EVENT_TIME_BLOCK_DROP',
          message: m.error_staffed_event_time_block_drop(),
        },
      } as AxiosResponse),
    );
    const user = userEvent.setup();
    renderWithProviders(
      <EventEditPreview
        cycleId="c-1"
        eventId="event-1"
        title="Domingo"
        start={START}
        end={END}
        eventTimeBlocks={BLOCKS}
      />,
    );
    await user.click(
      button(m.event_edit_preview_action_label({ title: 'Domingo' })),
    );
    await waitForDialogFocus();
    await user.click(button(m.event_edit_preview_run()));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Este horário tem voluntários escalados. Cancele-o em vez de removê-lo na edição.',
    );
    expect(within(alert).queryByRole('link')).toBeNull();
  });
});

describe('cancelling an Event', () => {
  async function open() {
    const user = userEvent.setup();
    renderWithProviders(
      <EventCancelDialog cycleId="c-1" eventId="event-1" title="Domingo" />,
    );
    await user.click(button(m.event_cancel_action_label({ title: 'Domingo' })));
    await waitForDialogFocus();
    return user;
  }

  async function confirm(user: Awaited<ReturnType<typeof open>>) {
    await user.type(
      screen.getByLabelText(
        m.event_cancel_confirm_label({ word: m.cancellation_confirm_word() }),
      ),
      m.cancellation_confirm_word(),
    );
    await user.click(button(m.event_cancel_confirm()));
    return screen.findByTestId('event-cancel-done');
  }

  it('warns that nobody will be told, off with people assigned', async () => {
    api.previewPlanningEventCancellation.mockResolvedValue(impact(true));
    api.cancelPlanningEvent.mockResolvedValue(impact(true));
    const user = await open();

    const shown = await screen.findByTestId('event-cancel-impact');
    expect(within(shown).getByRole('status')).toHaveTextContent(
      /^Ninguém será avisado deste cancelamento\.$/,
    );
    expect(shown).not.toHaveTextContent(m.event_cancel_volunteers_none());

    expect(await confirm(user)).toHaveTextContent(
      /^Cancelado\. Ninguém foi avisado\.$/,
    );
  });

  it('shows no warning and names nobody, off with nobody assigned', async () => {
    api.previewPlanningEventCancellation.mockResolvedValue(impact(false));
    api.cancelPlanningEvent.mockResolvedValue(impact(false));
    const user = await open();

    const shown = await screen.findByTestId('event-cancel-impact');
    expect(within(shown).queryByRole('status')).toBeNull();
    expect(screen.getByRole('dialog')).not.toHaveTextContent(SCHEDULING_WORDS);

    expect(await confirm(user)).toHaveTextContent(/^Cancelado\.$/);
  });

  it('says only that it loads, off', async () => {
    api.previewPlanningEventCancellation.mockReturnValue(new Promise(() => {}));
    await open();

    expect(
      screen.getByRole('status', { name: m.event_editor_loading() }),
    ).toBeInTheDocument();
  });

  it('warns nobody while on, and says who is told as before', async () => {
    church.schedulingOff = false;
    api.previewPlanningEventCancellation.mockResolvedValue({
      ...impact(false),
      volunteerCount: 1,
      ministryCount: 1,
    });
    api.cancelPlanningEvent.mockResolvedValue({
      ...impact(false),
      volunteerCount: 1,
    });
    const user = await open();

    const shown = await screen.findByTestId('event-cancel-impact');
    expect(within(shown).queryByRole('status')).toBeNull();
    expect(shown).toHaveTextContent(m.event_cancel_volunteers_one());
    expect(await confirm(user)).toHaveTextContent(m.event_cancel_done_one());
  });
});

describe('the template dialogs read the same while Scheduling is off and on, but for the schedules of existing Events', () => {
  async function textOf({ schedulingOff, ui }: TextOfInput) {
    church.schedulingOff = schedulingOff;
    const { unmount } = renderWithProviders(ui);
    const dialog = await screen.findByRole('alertdialog');
    await within(dialog).findByText(/2 ministérios/);
    const { textContent } = dialog;
    unmount();
    return textContent;
  }

  it.each([
    [
      'deleting a template',
      <TemplateDeleteDialog
        key="delete"
        templateId="template-1"
        templateName="Culto"
        publicBlockCount={1}
        onClose={vi.fn()}
        onDeleted={vi.fn()}
      />,
      'O que 2 ministérios configuraram nos horários deste modelo será removido.',
      {
        on: 'Os eventos existentes e suas escalas continuam como estão.',
        off: 'Os eventos existentes continuam como estão.',
      },
    ],
    [
      'removing a block',
      <TemplateBlockRemovalDialog
        key="block"
        open
        pending={false}
        blocks={[{ blockId: 'b-1', label: 'Vigília', ministryCount: 2 }]}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
      'Vigília: o que 2 ministérios configuraram será removido',
      { on: '', off: '' },
    ],
  ])('%s', async (_, ui, count, sentence) => {
    const off = await textOf({ schedulingOff: true, ui });
    const on = await textOf({ schedulingOff: false, ui });

    expect(off).toContain(count);
    expect(on).toContain(sentence.on);
    expect(off).toBe(on?.replace(sentence.on, sentence.off));
  });
});

interface TextOfInput {
  schedulingOff: boolean;
  ui: React.ReactElement;
}
