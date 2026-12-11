import { m } from '@church/i18n/messages';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScheduleExport } from '@/features/scheduling/components/prepare/schedule-export';
import type {
  GetSchedule200,
  GetScheduleExportData200,
  GetScheduleExportData200PartsItem,
} from '@/infrastructure/api/churchAPI.schemas';
import { SCHEDULE } from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import {
  answerDownload,
  onPhone,
  unfold,
  zippedNames,
} from '@/tests/features/scheduling/components/prepare/schedule-export-downloads';
import {
  chooseExportOption,
  choosePer,
  chooseSplits,
  exportOptions,
  secondSplitSelect,
  splitOptions,
  splitSelect,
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

function part(
  fields: Partial<GetScheduleExportData200PartsItem>,
): GetScheduleExportData200PartsItem {
  return {
    kind: 'all',
    name: null,
    week: null,
    path: [],
    singleSector: null,
    singleRole: null,
    groups: [],
    services: [],
    ...fields,
  };
}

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
  parts: [part({})],
};

const WEEK_ONE = { from: '2026-10-01', to: '2026-10-04' };
const WEEK_TWO = { from: '2026-10-05', to: '2026-10-11' };
const WEEKS = [
  part({ kind: 'week', week: WEEK_ONE }),
  part({ kind: 'week', week: WEEK_TWO }),
];
const SECTORS = ['Berçário', 'Maternal'].map((name) =>
  part({ kind: 'sector', name, singleSector: name }),
);
const step = (
  kind: 'sector' | 'week',
  name: string | null,
  week = null as typeof WEEK_ONE | null,
) => ({ kind, name, week });
/** Setor, then Semana: each Sector cut again by week; an empty combination is left out. */
const SECTOR_WEEKS = [
  ['Berçário', WEEK_ONE],
  ['Berçário', WEEK_TWO],
  ['Maternal', WEEK_TWO],
].map(([name, week]) =>
  part({
    kind: 'week',
    week: week as typeof WEEK_ONE,
    path: [
      step('sector', name as string),
      step('week', null, week as typeof WEEK_ONE),
    ],
    singleSector: name as string,
  }),
);
/** Role parts named R1, R2…, for a Ministry of many Roles. */
function roleParts(count: number) {
  return Array.from({ length: count }, (_, index) =>
    part({ kind: 'role', name: `R${index + 1}` }),
  );
}

const ROLE = { id: 'r1', name: 'Professor' };
const notFound = new AxiosError('Not Found', '404', undefined, undefined, {
  status: 404,
} as never);
const downloads: string[] = [];

interface ExportParams {
  format?: string;
  split?: string;
  per?: string;
  part?: number;
  page?: number;
}

/** The parts each split makes; Função makes `roleCount` of them. */
let roleCount = 2;
function partsOf(split?: string) {
  switch (split) {
    case 'week':
      return WEEKS;
    case 'sector':
      return SECTORS;
    case 'sector,week':
      return SECTOR_WEEKS;
    case 'role':
      return roleParts(roleCount);
    default:
      return EXPORT_DATA.parts;
  }
}

function dataCalls() {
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

function withRoles(count: number) {
  state.listMinistryRoles.mockResolvedValue({
    roles: Array.from({ length: count }, (_, index) => ({
      ...ROLE,
      id: `r${index}`,
    })),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  downloads.length = 0;
  state.data = { ...SCHEDULE, stage: 'published' };
  state.getEventGroups.mockResolvedValue({
    groups: [],
    catchAllName: null,
    templates: [],
  });
  withRoles(1);
  roleCount = 2;
  state.getScheduleExportData.mockImplementation(
    (_ministryId: string, _cycleId: string, params?: ExportParams) =>
      Promise.resolve({ ...EXPORT_DATA, parts: partsOf(params?.split) }),
  );
  // One image per part. A single export's images run through every part;
  // with Uma por parte, the part's own. Each page reports the file's count.
  state.getScheduleExportPreview.mockImplementation(
    (_ministryId: string, _cycleId: string, params: ExportParams) => {
      const parts = partsOf(params.split).length;
      // The first level Por arquivo: one file per part (a close enough server).
      const perPart = params.per?.split(',')[0] === 'part';
      const pages = perPart ? 1 : parts;
      const inRange = perPart ? (params.part ?? 1) <= parts : !params.part;
      return (params.page ?? 1) <= pages && inRange
        ? Promise.resolve({ svg: '<svg/>', imageCount: pages })
        : Promise.reject(notFound);
    },
  );
  // The same images as files, read by page until 404; one PDF.
  state.getScheduleExportFile.mockImplementation(
    (_ministryId: string, _cycleId: string, params: ExportParams) => {
      const parts = partsOf(params.split).length;
      // The first level Por arquivo: one file per part (a close enough server).
      const perPart = params.per?.split(',')[0] === 'part';
      const pages = params.format === 'pdf' || perPart ? 1 : parts;
      const inRange = perPart ? (params.part ?? 1) <= parts : !params.part;
      return (params.page ?? 1) <= pages && inRange
        ? Promise.resolve(new Blob([params.format ?? '']))
        : Promise.reject(notFound);
    },
  );
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: true,
  });
  URL.createObjectURL = vi.fn(() => 'blob:export');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push(this.download);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(window.navigator, 'canShare');
  Reflect.deleteProperty(window.navigator, 'share');
});

async function openDialog() {
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);
  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  return screen.getByRole('dialog', { name: m.export_dialog_title() });
}

const FILE_NAME = m.export_file_name({
  ministry: SCHEDULE.ministry.name,
  cycle: SCHEDULE.cycle.name,
});
const WEEK_ONE_NAME = m.export_part_week({ span: '01–04 out' });
const WEEK_TWO_NAME = m.export_part_week({ span: '05–11 out' });

function fileCalls(): ExportParams[] {
  return state.getScheduleExportFile.mock.calls.map(([, , params]) => params);
}

function previewImages(dialog: HTMLElement) {
  return within(dialog)
    .getAllByRole('img')
    .map((image) => image.getAttribute('alt'));
}

/** Baixar, or with Uma por parte Baixar esta parte or Baixar todas as partes. */
async function download(dialog: HTMLElement, name = m.export_download()) {
  const button = within(dialog).getByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

function perRadio(dialog: HTMLElement, option: string) {
  return within(dialog).queryByRole('radio', { name: option });
}

function partsSwitcher(dialog: HTMLElement) {
  return within(dialog).queryByRole('group', { name: m.export_parts_label() });
}

it('starts on Não separar without Event groups, offering no split by group', async () => {
  const dialog = await openDialog();

  await waitFor(() => expect(state.getEventGroups).toHaveBeenCalled());
  expect(await splitOptions({ dialog })).toEqual([
    m.export_split_none(),
    m.export_split_week(),
    m.export_split_sector(),
  ]);
  expect(splitSelect({ dialog })).toHaveTextContent(m.export_split_none());
});

it('starts unsplit, in date order, even when the Ministry has Event groups', async () => {
  withGroups();
  const dialog = await openDialog();

  await expect
    .poll(() => splitOptions({ dialog }))
    .toEqual([
      m.export_split_none(),
      m.export_split_group(),
      m.export_split_week(),
      m.export_split_sector(),
    ]);
  expect(splitSelect({ dialog })).toHaveTextContent(m.export_split_none());
  await waitFor(() =>
    expect(previewCalls()).toContainEqual({ format: 'png', page: 1 }),
  );
  await waitFor(() => expect(dataCalls()).toEqual([undefined]));
});

it('offers Por função only when the Ministry has more than one Role', async () => {
  withRoles(2);
  const dialog = await openDialog();

  await expect
    .poll(() => splitOptions({ dialog }))
    .toEqual([
      m.export_split_none(),
      m.export_split_week(),
      m.export_split_sector(),
      m.export_split_role(),
    ]);
});

it('shows the second level and how the parts come out only once split, Juntas first', async () => {
  const dialog = await openDialog();
  await waitFor(() => expect(previewCalls()).not.toEqual([]));

  expect(
    within(dialog).queryByRole('button', { name: m.export_split_add() }),
  ).toBeNull();
  expect(perRadio(dialog, m.export_per_together())).toBeNull();
  expect(perRadio(dialog, m.export_per_export())).toBeNull();
  expect(perRadio(dialog, m.export_per_part())).toBeNull();

  await chooseSplits({ dialog, splits: [m.export_split_week()] });

  expect(
    within(dialog).getByRole('button', { name: m.export_split_add() }),
  ).toBeInTheDocument();
  expect(perRadio(dialog, m.export_per_together())).toBeChecked();
  expect(perRadio(dialog, m.export_per_export())).not.toBeChecked();
  expect(perRadio(dialog, m.export_per_part())).not.toBeChecked();
  // A phone has no hover: the chosen way's sentence shows under the tiles.
  expect(
    within(dialog).getByText(m.export_per_together_hint()),
  ).toBeInTheDocument();
  expect(partsSwitcher(dialog)).toBeNull();
  // Juntas is the server's default: the preview asks for no `per`.
  await waitFor(() =>
    expect(previewCalls().at(-1)).toMatchObject({ split: 'week' }),
  );
  expect(previewCalls().at(-1)?.per).toBeUndefined();

  await choosePer({ dialog, option: m.export_per_export() });

  await waitFor(() =>
    expect(previewCalls().at(-1)).toMatchObject({
      split: 'week',
      per: 'export',
    }),
  );
  expect(
    within(dialog).getByText(m.export_per_export_hint()),
  ).toBeInTheDocument();
});

it('adds a second level from the other ways, never a third, and removes it with ✕', async () => {
  const user = userEvent.setup();
  withRoles(2);
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_sector()] });

  await user.click(
    within(dialog).getByRole('button', { name: m.export_split_add() }),
  );
  const second = secondSplitSelect({ dialog });
  expect(second).not.toBeNull();
  // The first way left: the second level starts on it.
  expect(second).toHaveTextContent(m.export_split_week());
  expect(
    await exportOptions({ dialog, setting: m.export_split_second_label() }),
  ).toEqual([m.export_split_week(), m.export_split_role()]);
  expect(
    within(dialog).queryByRole('button', { name: m.export_split_add() }),
  ).toBeNull();
  await waitFor(() =>
    expect(dataCalls()).toContainEqual({ split: 'sector,week' }),
  );
  // Each Sector cut again by week; the empty combination is left out.
  expect(
    await within(dialog).findByText(m.export_split_parts_other({ count: '3' })),
  ).toBeInTheDocument();

  await user.click(
    within(dialog).getByRole('button', {
      name: m.export_split_remove_second(),
    }),
  );

  expect(secondSplitSelect({ dialog })).toBeNull();
  expect(splitSelect({ dialog })).toHaveTextContent(m.export_split_sector());
  expect(
    within(dialog).getByRole('button', { name: m.export_split_add() }),
  ).toBeInTheDocument();
  // Back to the Sectors' parts, read before.
  expect(
    await within(dialog).findByText(m.export_split_parts_other({ count: '2' })),
  ).toBeInTheDocument();
});

it('drops the second level when the first takes its way or goes back to Não separar', async () => {
  const dialog = await openDialog();
  await chooseSplits({
    dialog,
    splits: [m.export_split_sector(), m.export_split_week()],
  });
  expect(secondSplitSelect({ dialog })).toHaveTextContent(
    m.export_split_week(),
  );

  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  expect(secondSplitSelect({ dialog })).toBeNull();

  await chooseSplits({
    dialog,
    splits: [m.export_split_sector(), m.export_split_week()],
  });
  await chooseSplits({ dialog, splits: [] });
  expect(splitSelect({ dialog })).toHaveTextContent(m.export_split_none());
  expect(secondSplitSelect({ dialog })).toBeNull();
  expect(perRadio(dialog, m.export_per_export())).toBeNull();
});

it('never remembers the split, nor one per part, between exports', async () => {
  withGroups();
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await choosePer({ dialog, option: m.export_per_part() });
  expect(splitSelect({ dialog })).toHaveTextContent(m.export_split_week());

  fireEvent.keyDown(dialog, { key: 'Escape' });
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: m.export_dialog_title() }),
    ).not.toBeInTheDocument(),
  );
  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  const reopened = screen.getByRole('dialog', {
    name: m.export_dialog_title(),
  });

  expect(splitSelect({ dialog: reopened })).toHaveTextContent(
    m.export_split_none(),
  );
  await chooseSplits({ dialog: reopened, splits: [m.export_split_week()] });
  expect(perRadio(reopened, m.export_per_together())).toBeChecked();
});

it("previews and downloads a single export's images in order, numbered through every part", async () => {
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_week()] });

  await waitFor(() =>
    expect(previewImages(dialog)).toEqual([
      m.export_preview_page({ page: '1' }),
      m.export_preview_page({ page: '2' }),
    ]),
  );
  expect(previewCalls().filter((params) => params.split === 'week')).toEqual([
    { format: 'png', split: 'week', page: 1 },
    { format: 'png', split: 'week', page: 2 },
  ]);

  await download(dialog);
  await answerDownload({ count: 2, option: m.export_download_separate() });

  await waitFor(() =>
    expect(downloads).toEqual([
      `${FILE_NAME} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
      `${FILE_NAME} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
    ]),
  );
  expect(fileCalls().filter((params) => params.split)).toEqual([
    { format: 'png', split: 'week', page: 1 },
    { format: 'png', split: 'week', page: 2 },
    { format: 'png', split: 'week', page: 3 },
  ]);
});

it('downloads one PDF holding every part', async () => {
  const dialog = await openDialog();
  await chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: m.export_file_pdf(),
  });
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await waitFor(() => expect(dataCalls()).toContainEqual({ split: 'week' }));
  await download(dialog);

  await waitFor(() => expect(downloads).toEqual([`${FILE_NAME}.pdf`]));
  expect(fileCalls().filter((params) => params.split)).toEqual([
    { format: 'pdf', split: 'week' },
  ]);
});

it('with Uma por parte, previews the part chosen in the switcher with its own count, and downloads it named after it', async () => {
  const user = userEvent.setup();
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await choosePer({ dialog, option: m.export_per_part() });

  const switcher = partsSwitcher(dialog) as HTMLElement;
  expect(
    within(switcher)
      .getAllByRole('button')
      .map((button) => [
        button.textContent,
        button.getAttribute('aria-pressed'),
      ]),
  ).toEqual([
    [WEEK_ONE_NAME, 'true'],
    [WEEK_TWO_NAME, 'false'],
  ]);
  await waitFor(() =>
    expect(previewCalls()).toContainEqual({
      format: 'png',
      split: 'week',
      per: 'part',
      part: 1,
      page: 1,
    }),
  );

  await user.click(
    within(switcher).getByRole('button', { name: WEEK_TWO_NAME }),
  );

  await waitFor(() =>
    expect(previewCalls().at(-1)).toEqual({
      format: 'png',
      split: 'week',
      per: 'part',
      part: 2,
      page: 1,
    }),
  );
  await waitFor(() =>
    expect(previewImages(dialog)).toEqual([
      m.export_preview_part_page({ part: WEEK_TWO_NAME, page: '1' }),
    ]),
  );
  // Arquivo and the summary count the part shown.
  const inPart = m.export_count_in_part({
    count: m.export_count_images_one(),
  });
  expect(
    within(dialog).getByRole('combobox', { name: m.export_file_label() }),
  ).toHaveTextContent(
    m.export_file_option({ file: m.export_file_image(), count: inPart }),
  );
  expect(dialog.querySelector('[data-export-summary]')).toHaveTextContent(
    m.export_summary_part({
      files: m.export_count_images_one(),
      part: WEEK_TWO_NAME,
    }),
  );

  await download(dialog, m.export_download_part());

  await waitFor(() =>
    expect(downloads).toEqual([`${FILE_NAME} - ${WEEK_TWO_NAME}.png`]),
  );
  // The part shown's images, read until the 404 past its last.
  expect(fileCalls().filter((params) => params.part === 2)).toEqual([
    { format: 'png', split: 'week', per: 'part', part: 2, page: 1 },
    { format: 'png', split: 'week', per: 'part', part: 2, page: 2 },
  ]);
});

it('with Uma por parte, makes the PDF of the part shown, named after both its cuts', async () => {
  const user = userEvent.setup();
  const dialog = await openDialog();
  await chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: m.export_file_pdf(),
  });
  await chooseSplits({
    dialog,
    splits: [m.export_split_sector(), m.export_split_week()],
  });
  await choosePer({ dialog, option: m.export_per_part() });
  await choosePer({ dialog, option: m.export_per_part(), level: 1 });
  const switcher = partsSwitcher(dialog) as HTMLElement;
  const name = `Maternal · ${WEEK_TWO_NAME}`;
  await user.click(await within(switcher).findByRole('button', { name }));

  await download(dialog, m.export_download_part());

  await waitFor(() =>
    expect(downloads).toEqual([`${FILE_NAME} - ${name}.pdf`]),
  );
  expect(fileCalls().filter((params) => params.part === 3)).toEqual([
    { format: 'pdf', split: 'sector,week', per: 'part,part', part: 3 },
  ]);
});

it('with Por arquivo on Setor and Juntas on Semana, makes one file per Sector, its weeks inside', async () => {
  const dialog = await openDialog();
  await chooseSplits({
    dialog,
    splits: [m.export_split_sector(), m.export_split_week()],
  });
  await choosePer({ dialog, option: m.export_per_part() });

  const switcher = partsSwitcher(dialog) as HTMLElement;
  expect(
    within(switcher)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['Berçário', 'Maternal']);
  await waitFor(() =>
    expect(previewCalls().at(-1)).toEqual({
      format: 'png',
      split: 'sector,week',
      per: 'part,together',
      part: 1,
      page: 1,
    }),
  );
});

it('never lets Semana separate more than Setor above it', async () => {
  const dialog = await openDialog();
  await chooseSplits({
    dialog,
    splits: [m.export_split_sector(), m.export_split_week()],
  });
  const second = (option: string) =>
    within(dialog).getAllByRole('radio', { name: option })[1];

  // Setor is Juntas: Semana can only be Juntas.
  expect(second(m.export_per_together())).toBeEnabled();
  expect(second(m.export_per_export())).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  expect(second(m.export_per_part())).toHaveAttribute('aria-disabled', 'true');

  await choosePer({ dialog, option: m.export_per_part() });
  await choosePer({ dialog, option: m.export_per_part(), level: 1 });
  // Setor back to Juntas takes Semana with it.
  await choosePer({ dialog, option: m.export_per_together() });

  expect(second(m.export_per_together())).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Nothing is a file of its own any more: the file switcher goes away.
  await waitFor(() => expect(partsSwitcher(dialog)).toBeNull());
});

it('offers Baixar todas as partes only with Uma por parte', async () => {
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );
  expect(
    within(dialog).queryByRole('button', {
      name: m.export_download_all_parts(),
    }),
  ).toBeNull();

  await choosePer({ dialog, option: m.export_per_part() });

  expect(
    within(dialog).queryByRole('button', { name: m.export_download() }),
  ).toBeNull();
  expect(
    within(dialog).getByRole('button', { name: m.export_download_part() }),
  ).toBeVisible();
  expect(
    within(dialog).getByRole('button', {
      name: m.export_download_all_parts(),
    }),
  ).toBeVisible();
});

it('with Uma por parte, Baixar todas as partes downloads every part, each named after it', async () => {
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await choosePer({ dialog, option: m.export_per_part() });

  await download(dialog, m.export_download_all_parts());
  await answerDownload({ count: 2, option: m.export_download_separate() });

  await waitFor(() =>
    expect(downloads).toEqual([
      `${FILE_NAME} - ${WEEK_ONE_NAME}.png`,
      `${FILE_NAME} - ${WEEK_TWO_NAME}.png`,
    ]),
  );
  expect(fileCalls().filter((params) => params.part === 2)).toEqual([
    { format: 'png', split: 'week', per: 'part', part: 2, page: 1 },
    { format: 'png', split: 'week', per: 'part', part: 2, page: 2 },
  ]);
});

it('with Uma por parte, Compartilhar sends only the part shown, never a ZIP', async () => {
  onPhone();
  const share = vi.fn(() => Promise.resolve());
  Object.defineProperty(window.navigator, 'canShare', {
    configurable: true,
    value: () => true,
  });
  Object.defineProperty(window.navigator, 'share', {
    configurable: true,
    value: share,
  });
  const user = userEvent.setup();
  const dialog = await openDialog();
  unfold({ dialog, group: m.export_group_what() });
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await choosePer({ dialog, option: m.export_per_part() });
  await user.click(
    within(partsSwitcher(dialog) as HTMLElement).getByRole('button', {
      name: WEEK_TWO_NAME,
    }),
  );
  await waitFor(() => expect(previewCalls().at(-1)).toMatchObject({ part: 2 }));
  const button = within(dialog).getByRole('button', {
    name: m.export_share(),
  });
  await waitFor(() => expect(button).toBeEnabled());

  fireEvent.click(button);

  expect(share).toHaveBeenCalledTimes(1);
  const [{ files }] = share.mock.calls[0] as unknown as [{ files: File[] }];
  expect(files.map((file) => [file.name, file.type])).toEqual([
    [`${FILE_NAME} - ${WEEK_TWO_NAME}.png`, 'image/png'],
  ]);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('zips every part under the export name, without a part in it', async () => {
  const dialog = await openDialog();
  await chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: m.export_file_pdf(),
  });
  await chooseSplits({ dialog, splits: [m.export_split_week()] });
  await choosePer({ dialog, option: m.export_per_part() });

  await download(dialog, m.export_download_all_parts());
  await answerDownload({ count: 2, option: m.export_download_zip() });

  await waitFor(() => expect(downloads).toEqual([`${FILE_NAME}.zip`]));
  expect(await zippedNames()).toEqual([
    `${FILE_NAME} - ${WEEK_ONE_NAME}.pdf`,
    `${FILE_NAME} - ${WEEK_TWO_NAME}.pdf`,
  ]);
});

it('keeps a row of buttons for up to 8 parts', async () => {
  withRoles(2);
  roleCount = 8;
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_role()] });
  await choosePer({ dialog, option: m.export_per_part() });

  await waitFor(() =>
    expect(
      within(partsSwitcher(dialog) as HTMLElement)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8']),
  );
});

it('turns the part switcher into a ‹ › stepper past 8 parts', async () => {
  const user = userEvent.setup();
  withRoles(2);
  roleCount = 9;
  const dialog = await openDialog();
  await chooseSplits({ dialog, splits: [m.export_split_role()] });
  await choosePer({ dialog, option: m.export_per_part() });

  const stepper = partsSwitcher(dialog) as HTMLElement;
  await waitFor(() =>
    expect(stepper).toHaveTextContent(
      `R1${m.export_part_position({ part: '1', count: '9' })}`,
    ),
  );
  expect(
    within(stepper)
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label')),
  ).toEqual([m.export_part_previous(), m.export_part_next()]);

  await user.click(
    within(stepper).getByRole('button', { name: m.export_part_next() }),
  );
  expect(stepper).toHaveTextContent(
    `R2${m.export_part_position({ part: '2', count: '9' })}`,
  );
  await waitFor(() =>
    expect(previewCalls().at(-1)).toEqual({
      format: 'png',
      split: 'role',
      per: 'part',
      part: 2,
      page: 1,
    }),
  );
  await user.click(
    within(stepper).getByRole('button', { name: m.export_part_previous() }),
  );
  await user.click(
    within(stepper).getByRole('button', { name: m.export_part_previous() }),
  );
  // Back past the first part: the last.
  expect(stepper).toHaveTextContent(
    `R9${m.export_part_position({ part: '9', count: '9' })}`,
  );
});

it('keeps the last preview in place, marked as updating, while the next one loads', async () => {
  const dialog = await openDialog();
  const preview = within(dialog).getByRole('region', {
    name: m.export_preview_label(),
  });
  await waitFor(() =>
    expect(within(preview).getAllByRole('img')).toHaveLength(1),
  );
  const pending = Promise.withResolvers<{ svg: string; imageCount: number }>();
  state.getScheduleExportPreview.mockImplementation(() => pending.promise);

  await chooseSplits({ dialog, splits: [m.export_split_week()] });

  await waitFor(() => expect(preview).toHaveAttribute('aria-busy', 'true'));
  expect(within(preview).getAllByRole('img')).toHaveLength(1);
  expect(within(preview).getByRole('status')).toHaveTextContent(
    m.export_preview_loading(),
  );
});
