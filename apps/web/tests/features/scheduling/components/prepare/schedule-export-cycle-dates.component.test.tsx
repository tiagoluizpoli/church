import { m } from '@church/i18n/messages';
import { parseInstant, resetClock, setTestClock } from '@lunalabs/time';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScheduleExport } from '@/features/scheduling/components/prepare/schedule-export';
import type { GetSchedule200 } from '@/infrastructure/api/churchAPI.schemas';
import { SCHEDULE } from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import {
  applyExportSettings,
  chooseExportOption,
  exportOptions,
  exportSetting,
} from '@/tests/features/scheduling/components/prepare/schedule-export-settings';
import { pickCalendarDate } from '@/tests/setup/date-picker';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderWithProviders } from '@/tests/setup/render';

const state = vi.hoisted(() => ({
  data: undefined as GetSchedule200 | undefined,
  getScheduleExportFile: vi.fn(),
  getScheduleExportData: vi.fn(),
  getScheduleExportPreview: vi.fn(),
  toastError: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: state.toastError } }));
vi.mock('@/features/scheduling/hooks/use-schedule', () => ({
  useSchedule: () => ({ data: state.data }),
}));
vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getEventGroups: async () => ({
      groups: [],
      catchAllName: null,
      templates: [],
    }),
  },
  exportApi: {
    getScheduleExportFile: state.getScheduleExportFile,
    getScheduleExportData: state.getScheduleExportData,
    getScheduleExportPreview: state.getScheduleExportPreview,
  },
}));
vi.mock('@tanstack/react-router', () => ({ Link: () => null }));

beforeEach(() => {
  vi.resetAllMocks();
  state.data = { ...SCHEDULE, stage: 'published' };
  const notFound = () =>
    Promise.reject(
      new AxiosError('404', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 404,
        statusText: '',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: null,
      }),
    );
  // One page or image of each file; 404 past it, as the server answers.
  state.getScheduleExportFile.mockImplementation(
    (_ministryId: string, _cycleId: string, params: { page?: number }) =>
      (params.page ?? 1) === 1
        ? Promise.resolve(new Blob(['%PDF']))
        : notFound(),
  );
  // The files are fetched once the preview settles.
  state.getScheduleExportPreview.mockImplementation(
    (_ministryId: string, _cycleId: string, params: { page: number }) =>
      params.page === 1
        ? Promise.resolve({ svg: '<svg/>', imageCount: 1 })
        : notFound(),
  );
  state.getScheduleExportData.mockResolvedValue({
    isDraft: false,
    duplicateNames: [],
    parts: [],
  });
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

interface DownloadInput {
  user: ReturnType<typeof userEvent.setup>;
  dialog: HTMLElement;
}

/** Previews the settings; Baixar turns on once their export data has loaded. */
async function download({ user, dialog }: DownloadInput) {
  await applyExportSettings({ dialog });
  const button = within(dialog).getByRole('button', {
    name: m.export_download(),
  });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
}

async function openDialog() {
  const user = userEvent.setup();
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);
  await user.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  const dialog = screen.getByRole('dialog', { name: m.export_dialog_title() });
  // These cases are about the Cycle and dates: they export the PDF.
  await chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: m.export_file_pdf(),
  });
  return { user, dialog };
}

afterEach(() => {
  resetClock();
});

/** Pins the Church's today (UTC in these tests). */
function today(day: string) {
  setTestClock({ instant: parseInstant({ value: `${day}T12:00:00Z` }) });
}

it('names the Ministry and Cycle in the header and offers no other Cycle', async () => {
  const { dialog } = await openDialog();

  expect(dialog).toHaveAccessibleDescription('Worship · January 2027');
  expect(
    within(dialog).queryByRole('button', { name: 'Ciclo anterior' }),
  ).toBeNull();
  expect(
    within(dialog).queryByRole('button', { name: 'Próximo ciclo' }),
  ).toBeNull();
});

it('offers only the whole Cycle or chosen dates for a past Cycle', async () => {
  today('2027-02-01');
  const { dialog } = await openDialog();

  expect(
    exportSetting({ dialog, setting: m.export_dates_label() }),
  ).toHaveTextContent(
    m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
  );
  expect(
    await exportOptions({ dialog, setting: m.export_dates_label() }),
  ).toEqual([
    m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
    m.export_pick_dates(),
  ]);
});

it('offers only the whole Cycle or chosen dates for a future Cycle', async () => {
  today('2026-12-31');
  const { dialog } = await openDialog();

  expect(
    await exportOptions({ dialog, setting: m.export_dates_label() }),
  ).toEqual([
    m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
    m.export_pick_dates(),
  ]);
});

it("exports from the Church's today to the Cycle end in the current Cycle", async () => {
  today('2027-01-31');
  const { user, dialog } = await openDialog();

  expect(
    await exportOptions({ dialog, setting: m.export_dates_label() }),
  ).toEqual([
    m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
    m.export_from_today(),
    m.export_pick_dates(),
  ]);
  await chooseExportOption({
    dialog,
    setting: m.export_dates_label(),
    option: m.export_from_today(),
  });
  expect(
    within(dialog).queryByRole('button', { name: m.export_from() }),
  ).toBeNull();
  await download({ user, dialog });
  await waitFor(() =>
    expect(state.getScheduleExportFile).toHaveBeenLastCalledWith('m', 'c', {
      format: 'pdf',
      from: '2027-01-31',
      to: '2027-01-31',
    }),
  );
});

it('keeps the chosen dates inside the Cycle', async () => {
  const { user, dialog } = await openDialog();
  await chooseExportOption({
    dialog,
    setting: m.export_dates_label(),
    option: m.export_pick_dates(),
  });

  await user.click(
    within(dialog).getByRole('button', { name: m.export_from() }),
  );
  expect(
    screen.getByRole('button', { name: /, 1 de janeiro de 2027/ }),
  ).toBeEnabled();
  expect(
    screen.getByRole('button', { name: /, 31 de janeiro de 2027/ }),
  ).toBeEnabled();
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Choose the Month' }),
    '11',
  );
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Choose the Year' }),
    '2026',
  );
  expect(
    screen.getByRole('button', { name: /, 31 de dezembro de 2026/ }),
  ).toBeDisabled();
});

it('narrows the export to dates inside the Cycle', async () => {
  const { user, dialog } = await openDialog();

  await chooseExportOption({
    dialog,
    setting: m.export_dates_label(),
    option: m.export_pick_dates(),
  });
  const from = within(dialog).getByRole('button', { name: m.export_from() });
  await pickCalendarDate({ user, trigger: from, date: '2027-01-10' });
  await pickCalendarDate({
    user,
    trigger: within(dialog).getByRole('button', { name: m.export_to() }),
    date: '2027-01-20',
  });
  await applyExportSettings({ dialog });
  expect(
    await within(dialog).findByText(
      m.export_summary({
        files: m.export_count_pdf_one(),
        format: m.export_layout_columns(),
        span: '10/01/2027 – 20/01/2027',
      }),
    ),
  ).toBeVisible();
  await download({ user, dialog });
  await waitFor(() =>
    expect(state.getScheduleExportFile).toHaveBeenLastCalledWith('m', 'c', {
      format: 'pdf',
      from: '2027-01-10',
      to: '2027-01-20',
    }),
  );
  expect(state.getScheduleExportData).toHaveBeenLastCalledWith('m', 'c', {
    from: '2027-01-10',
    to: '2027-01-20',
  });
});

it('shows the server message of a refused export', async () => {
  const body = new Blob([
    JSON.stringify({
      error: 'EXPORT_RANGE_OUTSIDE_CYCLE',
      message: 'Escolha datas entre 01/01/2027 e 31/01/2027.',
    }),
  ]);
  state.getScheduleExportFile.mockRejectedValue(
    new AxiosError('422', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 422,
      statusText: '',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: body,
    }),
  );
  const { dialog } = await openDialog();

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Escolha datas entre 01/01/2027 e 31/01/2027.',
  );
  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
});

it('shows the server message when the export data is refused', async () => {
  state.getScheduleExportData.mockRejectedValue(
    new AxiosError('400', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 400,
      statusText: '',
      headers: {},
      config: { headers: new AxiosHeaders() },
      data: {
        error: 'INVALID_DATE_RANGE',
        message: 'A data de término não pode ser anterior à data de início.',
      },
    }),
  );
  const { dialog } = await openDialog();

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'A data de término não pode ser anterior à data de início.',
  );
  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
});
