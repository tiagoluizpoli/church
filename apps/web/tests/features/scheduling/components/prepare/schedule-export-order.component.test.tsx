import { m } from '@church/i18n/messages';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScheduleExport } from '@/features/scheduling/components/prepare/schedule-export';
import type {
  GetSchedule200,
  GetScheduleExportData200,
} from '@/infrastructure/api/churchAPI.schemas';
import { SCHEDULE } from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import {
  applyExportSettings,
  chooseExportOption,
  chooseSplits,
} from '@/tests/features/scheduling/components/prepare/schedule-export-settings';
import { waitForDialogFocus } from '@/tests/setup/dialog';
import { renderWithProviders } from '@/tests/setup/render';

const state = vi.hoisted(() => ({
  data: undefined as GetSchedule200 | undefined,
  getEventGroups: vi.fn(),
  listMinistryRoles: vi.fn(),
  getScheduleExportFile: vi.fn(),
  getScheduleExportData: vi.fn(),
  getScheduleExportPreview: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/features/scheduling/hooks/use-schedule', () => ({
  useSchedule: () => ({ data: state.data }),
}));
vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    getEventGroups: state.getEventGroups,
    listMinistryRoles: state.listMinistryRoles,
  },
  exportApi: {
    getScheduleExportFile: state.getScheduleExportFile,
    getScheduleExportData: state.getScheduleExportData,
    getScheduleExportPreview: state.getScheduleExportPreview,
  },
}));
vi.mock('@tanstack/react-router', () => ({ Link: () => null }));

const EXPORT_DATA: GetScheduleExportData200 = {
  ministry: { name: 'Kids' },
  cycle: {
    name: 'Outubro 2026',
    startDate: '2026-10-01',
    endDate: '2026-10-31',
  },
  range: { from: '2026-10-01', to: '2026-10-31' },
  isDraft: false,
  hasUnsentChanges: false,
  singleSector: null,
  singleRole: null,
  duplicateNames: [],
  parts: [
    {
      kind: 'all',
      name: null,
      week: null,
      path: [],
      singleSector: null,
      singleRole: null,
      groups: [],
      services: [],
    },
  ],
};

const notFound = new AxiosError('Not Found', '404', undefined, undefined, {
  status: 404,
} as never);

interface ExportParams {
  format?: string;
  split?: string;
  order?: string;
  page?: number;
}

function dataCalls(): (ExportParams | undefined)[] {
  return state.getScheduleExportData.mock.calls.map(([, , params]) => params);
}

function previewCalls(): ExportParams[] {
  return state.getScheduleExportPreview.mock.calls.map(
    ([, , params]) => params,
  );
}

function withGroups() {
  state.getEventGroups.mockResolvedValue({
    groups: [{ name: 'Domingos', templates: [] }],
    catchAllName: null,
    templates: [],
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  state.data = { ...SCHEDULE, stage: 'published' };
  state.getEventGroups.mockResolvedValue({
    groups: [],
    catchAllName: null,
    templates: [],
  });
  state.listMinistryRoles.mockResolvedValue({
    roles: [{ id: 'r1', name: 'Professor' }],
  });
  state.getScheduleExportData.mockResolvedValue(EXPORT_DATA);
  // Two images by date, one by group: the groups share an image.
  state.getScheduleExportPreview.mockImplementation(
    (_ministryId: string, _cycleId: string, params: ExportParams) => {
      const pages = params.order === 'group' ? 1 : 2;
      return (params.page ?? 1) <= pages
        ? Promise.resolve({ svg: '<svg/>', imageCount: pages })
        : Promise.reject(notFound);
    },
  );
  state.getScheduleExportFile.mockImplementation(
    (_ministryId: string, _cycleId: string, params: ExportParams) =>
      (params.page ?? 1) <= 1
        ? Promise.resolve(new Blob([params.format ?? '']))
        : Promise.reject(notFound),
  );
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: true,
  });
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function openDialog() {
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);
  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  return screen.getByRole('dialog', { name: m.export_dialog_title() });
}

function orderGroup(dialog: HTMLElement) {
  return within(dialog).queryByRole('radiogroup', {
    name: m.export_order_label(),
  });
}

function orderRadio(dialog: HTMLElement, option: string) {
  return within(orderGroup(dialog) as HTMLElement).getByRole('radio', {
    name: option,
  });
}

/** Picks Data or Grupo and previews it. */
async function chooseOrder(dialog: HTMLElement, option: string) {
  await userEvent.setup().click(orderRadio(dialog, option));
  await applyExportSettings({ dialog });
}

function summary(dialog: HTMLElement) {
  return dialog.querySelector('[data-export-summary]');
}

const SPAN = m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' });

it('hides Ordenar por when the Ministry has no Event groups', async () => {
  const dialog = await openDialog();

  await waitFor(() => expect(state.getEventGroups).toHaveBeenCalled());
  await waitFor(() => expect(previewCalls()).not.toEqual([]));
  expect(orderGroup(dialog)).toBeNull();
});

it('starts on Data, asking the server for its default order', async () => {
  withGroups();
  const dialog = await openDialog();

  await waitFor(() => expect(orderGroup(dialog)).not.toBeNull());
  expect(orderRadio(dialog, m.export_order_date())).toBeChecked();
  expect(orderRadio(dialog, m.export_order_group())).not.toBeChecked();
  await waitFor(() =>
    expect(previewCalls()).toContainEqual({ format: 'png', page: 1 }),
  );
  expect(dataCalls()).toEqual([undefined]);
});

it('previews and reads the export ordered by group with Grupo', async () => {
  withGroups();
  const dialog = await openDialog();
  await waitFor(() => expect(orderGroup(dialog)).not.toBeNull());

  await chooseOrder(dialog, m.export_order_group());

  await waitFor(() =>
    expect(previewCalls()).toContainEqual({
      format: 'png',
      page: 1,
      order: 'group',
    }),
  );
  await waitFor(() => expect(dataCalls()).toContainEqual({ order: 'group' }));
  // Arquivo counts the images of the order shown.
  await waitFor(() =>
    expect(
      within(dialog).getByRole('combobox', { name: m.export_file_label() }),
    ).toHaveTextContent(m.export_count_images_one()),
  );
});

it('names the order in the footer summary only for Grupo', async () => {
  withGroups();
  const dialog = await openDialog();
  const byDate = m.export_summary({
    files: m.export_count_images_other({ count: '2' }),
    format: m.export_layout_columns(),
    span: SPAN,
  });
  await waitFor(() => expect(summary(dialog)).toHaveTextContent(byDate));
  expect(summary(dialog)).not.toHaveTextContent(
    m.export_summary_by_group({ summary: byDate }),
  );

  await chooseOrder(dialog, m.export_order_group());

  await waitFor(() =>
    expect(summary(dialog)).toHaveTextContent(
      m.export_summary_by_group({
        summary: m.export_summary({
          files: m.export_count_images_one(),
          format: m.export_layout_columns(),
          span: SPAN,
        }),
      }),
    ),
  );
});

it('disables Grupo with its reason while Separar uses grupo, ordering by date', async () => {
  withGroups();
  const dialog = await openDialog();
  await waitFor(() => expect(orderGroup(dialog)).not.toBeNull());
  await chooseOrder(dialog, m.export_order_group());

  await chooseSplits({ dialog, splits: [m.export_split_group()] });

  expect(orderRadio(dialog, m.export_order_group())).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(orderRadio(dialog, m.export_order_date())).toBeChecked();
  expect(dialog).toHaveTextContent(m.export_order_group_split_reason());
  await waitFor(() => expect(dataCalls().at(-1)).toEqual({ split: 'group' }));

  await chooseSplits({ dialog, splits: [] });

  expect(orderRadio(dialog, m.export_order_group())).not.toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(dialog).not.toHaveTextContent(m.export_order_group_split_reason());
});

it('keeps Grupo for Excel, whose rows the export data orders', async () => {
  withGroups();
  const dialog = await openDialog();
  await waitFor(() => expect(orderGroup(dialog)).not.toBeNull());

  await chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: m.export_file_excel(),
  });
  await chooseOrder(dialog, m.export_order_group());

  expect(orderRadio(dialog, m.export_order_group())).toBeChecked();
  await waitFor(() => expect(dataCalls()).toContainEqual({ order: 'group' }));
});

it('sets Ordenar back to Data when Separar picks grupo, still Data once the cut goes', async () => {
  withGroups();
  const dialog = await openDialog();
  await waitFor(() => expect(orderGroup(dialog)).not.toBeNull());
  await chooseOrder(dialog, m.export_order_group());
  await chooseSplits({ dialog, splits: [m.export_split_group()] });

  await chooseSplits({ dialog, splits: [] });

  expect(orderRadio(dialog, m.export_order_date())).toBeChecked();
  expect(orderRadio(dialog, m.export_order_group())).not.toBeChecked();
});
