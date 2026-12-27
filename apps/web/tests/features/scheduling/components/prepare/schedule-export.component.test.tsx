import { m } from '@church/i18n/messages';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { AxiosError } from 'axios';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScheduleExport } from '@/features/scheduling/components/prepare/schedule-export';
import { EXPORT_PREVIEW_PAUSE_MS } from '@/features/scheduling/components/prepare/schedule-export-preview';
import type {
  GetSchedule200,
  GetScheduleExportData200,
} from '@/infrastructure/api/churchAPI.schemas';
import { SCHEDULE } from '@/tests/features/scheduling/components/prepare/preparation-block.fixtures';
import {
  answerDownload,
  downloadChoice,
  onPhone,
  unfold,
  zippedNames,
} from '@/tests/features/scheduling/components/prepare/schedule-export-downloads';
import {
  applyExportSettings,
  chooseExportOption,
  exportOptions,
  exportSetting,
} from '@/tests/features/scheduling/components/prepare/schedule-export-settings';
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

const EXPORT_DATA: GetScheduleExportData200 = {
  ministry: { name: 'Worship' },
  cycle: { name: 'Março 2027', startDate: '2027-01-01', endDate: '2027-01-31' },
  range: { from: '2027-01-01', to: '2027-01-31' },
  isDraft: false,
  hasUnsentChanges: false,
  singleSector: null,
  singleRole: null,
  duplicateNames: [],
  parts: [],
};

/** Baixar turns on once the export data has loaded. */
async function clickDownload(dialog: HTMLElement) {
  const button = within(dialog).getByRole('button', {
    name: m.export_download(),
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}

const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
const png = new Blob(['PNG'], { type: 'image/png' });
const downloads: string[] = [];
const notFound = new AxiosError('Not Found', '404', undefined, undefined, {
  status: 404,
} as never);

interface FileParams {
  format: string;
  layout?: string;
  page?: number;
}

/**
 * The server's preview: two A4 pages, one per card image, `images` column
 * images; each page says how many images the export makes.
 */
function previewPages({ pdfPages = 2, cards = 2, images = 1 } = {}) {
  state.getScheduleExportPreview.mockImplementation(
    (_ministryId: string, _cycleId: string, params: FileParams) => {
      const pages =
        params.layout === 'phone'
          ? cards
          : params.format === 'pdf'
            ? pdfPages
            : images;
      return (params.page ?? 1) <= pages
        ? Promise.resolve({ svg: '<svg/>', imageCount: pages })
        : Promise.reject(notFound);
    },
  );
}

/**
 * The server's files: one PDF, `cards` card images and `images` column PNGs,
 * the images read by page until 404.
 */
function filePages({ images = 1, cards = 2 } = {}) {
  state.getScheduleExportFile.mockImplementation(
    (_ministryId: string, _cycleId: string, params: FileParams) => {
      if (params.format === 'pdf') return Promise.resolve(pdf);
      const count = params.layout === 'phone' ? cards : images;
      return (params.page ?? 1) <= count
        ? Promise.resolve(png)
        : Promise.reject(notFound);
    },
  );
}

const IMAGE_FILE_CALLS = [1, 2, 3].map((page) => ({ format: 'png', page }));

const CARD_FILE_CALLS = [1, 2, 3].map((page) => ({
  format: 'png',
  layout: 'phone',
  page,
}));

function chooseFile(dialog: HTMLElement, name: string) {
  return chooseExportOption({
    dialog,
    setting: m.export_file_label(),
    option: name,
  });
}

/** Layout's tiles, in order. */
function layoutTiles(dialog: HTMLElement) {
  return within(
    within(dialog).getByRole('radiogroup', { name: m.export_layout_label() }),
  ).getAllByRole('radio');
}

async function chooseLayout(dialog: HTMLElement, name: string, apply = true) {
  fireEvent.click(within(dialog).getByRole('radio', { name }));
  if (apply) await applyExportSettings({ dialog });
}

interface ShareSupport {
  canShare?: (data: ShareData) => boolean;
  share?: (data: ShareData) => Promise<void>;
}

/** The device's Web Share support; jsdom has none. */
function setShare({ canShare, share }: ShareSupport) {
  for (const [key, value] of Object.entries({ canShare, share })) {
    Object.defineProperty(window.navigator, key, {
      configurable: true,
      value,
    });
  }
}

function fileCalls() {
  return state.getScheduleExportFile.mock.calls.map(([, , params]) => params);
}

function previewCalls() {
  return state.getScheduleExportPreview.mock.calls.map(
    ([, , params]) => params,
  );
}

function setOnline(online: boolean) {
  Object.defineProperty(window.navigator, 'onLine', {
    configurable: true,
    value: online,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  downloads.length = 0;
  state.data = {
    ...SCHEDULE,
    stage: 'published',
    cycle: { ...SCHEDULE.cycle, name: 'Março: 2027' },
  };
  filePages();
  state.getScheduleExportData.mockResolvedValue(EXPORT_DATA);
  previewPages();
  setShare({});
  setOnline(true);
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
});

it('opens on the Schedule Cycle, Datas em colunas and Imagem, and downloads every image', async () => {
  filePages({ images: 2 });
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);

  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  const dialog = screen.getByRole('dialog', { name: m.export_dialog_title() });
  expect(dialog).toHaveAccessibleDescription('Worship · Março: 2027');
  expect(
    within(dialog).getByText(
      m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
    ),
  ).toBeVisible();
  expect(
    within(dialog).getByRole('radio', { name: m.export_layout_columns() }),
  ).toBeChecked();
  expect(
    exportSetting({ dialog, setting: m.export_file_label() }),
  ).toHaveTextContent(m.export_file_image());

  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_separate() });

  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  await waitFor(() =>
    expect(downloads).toEqual([
      `${name} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
      `${name} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
    ]),
  );
  // Datas em colunas is the server's default layout: the requests leave it out.
  expect(fileCalls()).toEqual(IMAGE_FILE_CALLS);
  // The page says the export is one image: nothing is read past it.
  expect(previewCalls()).toEqual([{ format: 'png', page: 1 }]);
  expect(URL.createObjectURL).toHaveBeenCalledWith(png);
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: m.export_dialog_title() }),
    ).not.toBeInTheDocument(),
  );
});

it('lists the layouts and files, and turns Layout off for Excel', async () => {
  const dialog = await openDialog();

  expect(layoutTiles(dialog).map((tile) => tile.textContent)).toEqual([
    m.export_layout_columns(),
    m.export_layout_rows(),
    m.export_layout_wall(),
    m.export_layout_phone(),
  ]);
  await waitFor(() => expect(footerSummary(dialog)).not.toBeNull());
  expect(
    await exportOptions({ dialog, setting: m.export_file_label() }),
  ).toEqual([
    m.export_file_option({
      file: m.export_file_image(),
      count: m.export_count_images_one(),
    }),
    m.export_file_option({
      file: m.export_file_pdf(),
      count: m.export_count_pdf_one(),
    }),
    m.export_file_option({
      file: m.export_file_excel(),
      count: m.export_count_sheet(),
    }),
  ]);
  await chooseFile(dialog, m.export_file_excel());

  for (const tile of layoutTiles(dialog)) {
    expect(tile).toHaveAttribute('aria-disabled', 'true');
  }
});

it('offers full names by default, and first and last name for the preview, data and files', async () => {
  const dialog = await openDialog();

  expect(
    exportSetting({ dialog, setting: m.export_names_label() }),
  ).toHaveTextContent(m.export_names_full());
  // The hint describes the short option, so it shows only while that is chosen.
  expect(within(dialog).queryByText(m.export_names_hint())).toBeNull();
  expect(
    await exportOptions({ dialog, setting: m.export_names_label() }),
  ).toEqual([m.export_names_full(), m.export_names_short()]);
  // Full names are the server's default: the requests leave them out.
  await waitFor(() =>
    expect(state.getScheduleExportData).toHaveBeenLastCalledWith('m', 'c'),
  );
  await waitFor(() =>
    expect(previewCalls()).toEqual([{ format: 'png', page: 1 }]),
  );

  await chooseExportOption({
    dialog,
    setting: m.export_names_label(),
    option: m.export_names_short(),
  });
  expect(within(dialog).getByText(m.export_names_hint())).toBeVisible();
  await clickDownload(dialog);

  await waitFor(() =>
    expect(previewCalls().slice(1)).toEqual([
      { format: 'png', names: 'short', page: 1 },
    ]),
  );
  expect(state.getScheduleExportData).toHaveBeenLastCalledWith('m', 'c', {
    names: 'short',
  });
  await waitFor(() =>
    expect(fileCalls().slice(-2)).toEqual([
      { format: 'png', names: 'short', page: 1 },
      { format: 'png', names: 'short', page: 2 },
    ]),
  );
});

it('turns Nomes off for Excel and reads its data with full names', async () => {
  const dialog = await openDialog();
  await chooseExportOption({
    dialog,
    setting: m.export_names_label(),
    option: m.export_names_short(),
  });

  await chooseFile(dialog, m.export_file_excel());

  expect(
    exportSetting({ dialog, setting: m.export_names_label() }),
  ).toBeDisabled();
  await act(
    () =>
      new Promise((resolve) => setTimeout(resolve, EXPORT_PREVIEW_PAUSE_MS)),
  );
  // The full-name data read on opening is kept in the browser: Excel asks again for nothing.
  expect(state.getScheduleExportData.mock.calls).toEqual([
    ['m', 'c'],
    ['m', 'c', { names: 'short' }],
  ]);
});

it('names a single image without a part number', async () => {
  const dialog = await openDialog();

  await clickDownload(dialog);

  await waitFor(() =>
    expect(downloads).toEqual([
      `${m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' })}.png`,
    ]),
  );
});

it('downloads the Cartões para celular images in the phone layout', async () => {
  const dialog = await openDialog();
  await chooseLayout(dialog, m.export_layout_phone());

  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_separate() });

  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  await waitFor(() =>
    expect(downloads).toEqual([
      `${name} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
      `${name} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
    ]),
  );
  expect(fileCalls().slice(-3)).toEqual(CARD_FILE_CALLS);
});

it('downloads the Datas em linhas image in the rows layout', async () => {
  const dialog = await openDialog();
  await chooseLayout(dialog, m.export_layout_rows());

  await clickDownload(dialog);

  await waitFor(() =>
    expect(downloads).toEqual([
      `${m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' })}.png`,
    ]),
  );
  expect(fileCalls().slice(-2)).toEqual([
    { format: 'png', layout: 'rows', page: 1 },
    { format: 'png', layout: 'rows', page: 2 },
  ]);
});

it('downloads the Mural de cartões images in the wall layout', async () => {
  filePages({ images: 2 });
  const dialog = await openDialog();
  await chooseLayout(dialog, m.export_layout_wall());

  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_separate() });

  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  await waitFor(() =>
    expect(downloads).toEqual([
      `${name} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
      `${name} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
    ]),
  );
  expect(fileCalls().slice(-3)).toEqual(
    [1, 2, 3].map((page) => ({ format: 'png', layout: 'wall', page })),
  );
});

it('asks how to download several files, and zips them under the export name', async () => {
  filePages({ images: 3 });
  const dialog = await openDialog();

  await clickDownload(dialog);
  const choice = await downloadChoice(3);
  // The ZIP is the default: the main action, at the end of the row.
  expect(
    within(choice)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual([
    m.export_download_cancel(),
    m.export_download_separate(),
    m.export_download_zip(),
  ]);
  expect(downloads).toEqual([]);
  fireEvent.click(
    within(choice).getByRole('button', { name: m.export_download_zip() }),
  );

  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  await waitFor(() => expect(downloads).toEqual([`${name}.zip`]));
  expect(await zippedNames()).toEqual(
    ['1', '2', '3'].map(
      (part) => `${name} - ${m.export_file_part({ part, count: '3' })}.png`,
    ),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: m.export_dialog_title() }),
    ).not.toBeInTheDocument(),
  );
});

it('asks again every time, and Cancelar downloads nothing', async () => {
  filePages({ images: 2 });
  const dialog = await openDialog();

  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_cancel() });
  await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  expect(downloads).toEqual([]);
  expect(dialog).toBeVisible();

  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_separate() });

  await waitFor(() => expect(downloads).toHaveLength(2));
});

it('downloads the whole Cycle as one PDF', async () => {
  const dialog = await openDialog();
  await chooseFile(dialog, m.export_file_pdf());

  await clickDownload(dialog);

  await waitFor(() =>
    expect(downloads).toEqual([
      `${m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' })}.pdf`,
    ]),
  );
  expect(fileCalls().at(-1)).toEqual({ format: 'pdf' });
  expect(URL.createObjectURL).toHaveBeenCalledWith(pdf);
  // One file never asks.
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('says so and keeps Baixar off when the files cannot be fetched', async () => {
  state.getScheduleExportFile.mockRejectedValue(new Error('offline'));
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);

  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  const dialog = screen.getByRole('dialog', { name: m.export_dialog_title() });

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    m.export_download_failed(),
  );
  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
});

async function openDialog() {
  renderWithProviders(<ScheduleExport ministryId="m" cycleId="c" />);
  fireEvent.click(screen.getByRole('button', { name: m.export_open() }));
  await waitForDialogFocus();
  return screen.getByRole('dialog', { name: m.export_dialog_title() });
}

it('waits for the export data before Baixar turns on', async () => {
  state.getScheduleExportData.mockReturnValue(new Promise(() => {}));
  const dialog = await openDialog();

  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
});

it('shows no notice for a published Schedule with nothing unsent', async () => {
  const dialog = await openDialog();

  await waitFor(() =>
    expect(state.getScheduleExportData).toHaveBeenCalledExactlyOnceWith(
      'm',
      'c',
    ),
  );
  expect(within(dialog).queryByText(m.export_draft_notice())).toBeNull();
  expect(within(dialog).queryByText(m.export_unsent_changes())).toBeNull();
  expect(
    within(dialog).queryByText(m.export_duplicate_names_title()),
  ).toBeNull();
});

it('says a never-published Schedule downloads as a Rascunho', async () => {
  filePages({ images: 2 });
  state.getScheduleExportData.mockResolvedValue({
    ...EXPORT_DATA,
    isDraft: true,
  });
  const dialog = await openDialog();

  expect(
    await within(dialog).findByText(m.export_draft_notice()),
  ).toBeVisible();
  expect(within(dialog).queryByText(m.export_unsent_changes())).toBeNull();
  await clickDownload(dialog);
  await answerDownload({ count: 2, option: m.export_download_zip() });

  // The ZIP is a Rascunho too; the files inside keep their own names.
  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  await waitFor(() =>
    expect(downloads).toEqual([`${name} - ${m.export_draft()}.zip`]),
  );
  expect(await zippedNames()).toEqual([
    `${name} - ${m.export_draft()} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
    `${name} - ${m.export_draft()} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
  ]);
});

it('hints at changes not yet sent to the volunteers', async () => {
  state.getScheduleExportData.mockResolvedValue({
    ...EXPORT_DATA,
    hasUnsentChanges: true,
  });
  const dialog = await openDialog();

  expect(
    await within(dialog).findByText(m.export_unsent_changes()),
  ).toBeVisible();
  expect(within(dialog).queryByText(m.export_draft_notice())).toBeNull();
});

it('flags volunteers with the same name, names as registered', async () => {
  state.getScheduleExportData.mockResolvedValue({
    ...EXPORT_DATA,
    duplicateNames: [
      ['Ana Souza', 'Ána  Souza'],
      ['Bruno Lima', 'bruno lima'],
    ],
  });
  const dialog = await openDialog();

  const notice = (
    await within(dialog).findByText(m.export_duplicate_names_title())
  ).closest('[role="status"]') as HTMLElement;
  expect(notice).toBeVisible();
  const items = within(notice)
    .getAllByRole('listitem')
    .map((item) => item.textContent);
  expect(items).toEqual(['Ana Souza · Ána  Souza', 'Bruno Lima · bruno lima']);
});

it('previews every page of the file with a link to each at full size', async () => {
  previewPages({ images: 2 });
  const dialog = await openDialog();

  const pages = await within(dialog).findAllByRole('img', {
    name: /./,
  });
  expect(pages.map((page) => page.getAttribute('alt'))).toEqual([
    m.export_preview_page({ page: '1' }),
    m.export_preview_page({ page: '2' }),
  ]);
  const links = within(dialog).getAllByRole('link', {
    name: m.export_preview_full_size(),
  });
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect(link).toHaveAttribute('href', 'blob:export');
    expect(link).toHaveAttribute('target', '_blank');
  }
  expect(previewCalls()).toEqual(IMAGE_FILE_CALLS.slice(0, 2));
});

it('previews the settings by itself after a pause, with no request per click', async () => {
  const dialog = await openDialog();
  await within(dialog).findAllByRole('img');
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );
  expect(
    within(dialog).queryByRole('button', { name: /Atualizar|Refresh/ }),
  ).toBeNull();
  const settled = previewCalls().length;

  for (const name of [
    m.export_layout_phone(),
    m.export_layout_rows(),
    m.export_layout_phone(),
    m.export_layout_rows(),
  ]) {
    await chooseLayout(dialog, name, false);
  }
  await act(
    () =>
      new Promise((resolve) =>
        setTimeout(resolve, EXPORT_PREVIEW_PAUSE_MS - 200),
      ),
  );
  expect(previewCalls()).toHaveLength(settled);

  await waitFor(() =>
    expect(previewCalls().slice(settled)).toEqual([
      { format: 'png', layout: 'rows', page: 1 },
    ]),
  );
  expect(
    await within(dialog).findByRole('img', {
      name: m.export_preview_page({ page: '1' }),
    }),
  ).toBeVisible();
});

it('shows a setting already previewed at once, without asking the server again', async () => {
  const dialog = await openDialog();
  await within(dialog).findAllByRole('img');
  await chooseLayout(dialog, m.export_layout_phone());
  await waitFor(() =>
    expect(within(dialog).getAllByRole('img')).toHaveLength(2),
  );
  const seen = {
    previews: previewCalls().length,
    data: state.getScheduleExportData.mock.calls.length,
    files: fileCalls().length,
  };

  await chooseLayout(dialog, m.export_layout_columns(), false);

  // At once: no pause, and the browser's render of the table, not a new one.
  expect(within(dialog).getAllByRole('img')).toHaveLength(1);
  await act(
    () =>
      new Promise((resolve) => setTimeout(resolve, EXPORT_PREVIEW_PAUSE_MS)),
  );
  expect(previewCalls()).toHaveLength(seen.previews);
  expect(state.getScheduleExportData).toHaveBeenCalledTimes(seen.data);
  expect(fileCalls()).toHaveLength(seen.files);
});

it('says what each Arquivo gives and sums it up in the footer', async () => {
  previewPages({ images: 4, pdfPages: 4 });
  const dialog = await openDialog();

  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_summary({
        files: m.export_count_images_other({ count: '4' }),
        format: m.export_layout_columns(),
        span: m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
      }),
    ),
  );
  expect(
    await exportOptions({ dialog, setting: m.export_file_label() }),
  ).toEqual([
    m.export_file_option({
      file: m.export_file_image(),
      count: m.export_count_images_other({ count: '4' }),
    }),
    m.export_file_option({
      file: m.export_file_pdf(),
      count: m.export_count_pdf_other({ count: '4' }),
    }),
    m.export_file_option({
      file: m.export_file_excel(),
      count: m.export_count_sheet(),
    }),
  ]);

  await chooseFile(dialog, m.export_file_pdf());
  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_summary({
        files: m.export_count_pdf_other({ count: '4' }),
        format: m.export_layout_columns(),
        span: m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
      }),
    ),
  );
  await chooseFile(dialog, m.export_file_excel());
  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_summary({
        files: m.export_count_sheet(),
        format: m.export_file_excel(),
        span: m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
      }),
    ),
  );
});

it('counts one image and one PDF page in the singular', async () => {
  previewPages({ images: 1, pdfPages: 1 });
  const dialog = await openDialog();

  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_count_images_one(),
    ),
  );
  expect(
    await exportOptions({ dialog, setting: m.export_file_label() }),
  ).toContain(
    m.export_file_option({
      file: m.export_file_pdf(),
      count: m.export_count_pdf_one(),
    }),
  );
  expect(
    within(dialog).queryByRole('button', { name: m.export_use_pdf() }),
  ).toBeNull();
});

it('suggests the PDF beside the preview past 3 images, and Usar PDF switches Arquivo', async () => {
  previewPages({ images: 3, pdfPages: 3 });
  const dialog = await openDialog();
  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_count_images_other({ count: '3' }),
    ),
  );
  expect(
    within(dialog).queryByText(m.export_many_images({ count: '3' })),
  ).toBeNull();

  previewPages({ images: 4, pdfPages: 4 });
  await chooseLayout(dialog, m.export_layout_rows());

  const notice = await within(dialog).findByText(
    m.export_many_images({ count: '4' }),
  );
  // Beside the preview, never on its images.
  expect(
    within(dialog)
      .getByRole('region', { name: m.export_preview_label() })
      .contains(notice),
  ).toBe(false);
  fireEvent.click(
    within(dialog).getByRole('button', { name: m.export_use_pdf() }),
  );

  expect(
    exportSetting({ dialog, setting: m.export_file_label() }),
  ).toHaveTextContent(m.export_file_pdf());
  await waitFor(() =>
    expect(
      within(dialog).queryByText(m.export_many_images({ count: '4' })),
    ).toBeNull(),
  );
});

it('says there is no preview and no export without a connection', async () => {
  setOnline(false);
  const dialog = await openDialog();

  expect(within(dialog).getByText(m.export_offline())).toBeVisible();
  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
  expect(within(dialog).queryByRole('img')).not.toBeInTheDocument();
  expect(state.getScheduleExportPreview).not.toHaveBeenCalled();

  setOnline(true);
  act(() => {
    window.dispatchEvent(new Event('online'));
  });

  expect(await within(dialog).findAllByRole('img')).toHaveLength(1);
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );
});

it('says so when the preview cannot be rendered', async () => {
  state.getScheduleExportPreview.mockRejectedValue(new Error('boom'));
  const dialog = await openDialog();

  expect(
    await within(dialog).findByText(m.export_preview_failed()),
  ).toBeVisible();
});

it('previews only the chosen dates', async () => {
  const dialog = await openDialog();
  await within(dialog).findAllByRole('img');

  await chooseExportOption({
    dialog,
    setting: m.export_dates_label(),
    option: m.export_pick_dates(),
  });

  await waitFor(() =>
    expect(previewCalls()).toContainEqual({
      format: 'png',
      page: 1,
      from: '2027-01-01',
      to: '2027-01-31',
    }),
  );
});

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = () => {};
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function footerSummary(dialog: HTMLElement) {
  return within(dialog).queryByText(/ · /, {
    selector: '[data-export-summary]',
  });
}

it('fetches the files once the preview settles and turns Baixar on when they are ready', async () => {
  const preview = deferred<{ svg: string; imageCount: number }>();
  const file = deferred<Blob>();
  state.getScheduleExportPreview.mockReturnValueOnce(preview.promise);
  state.getScheduleExportFile.mockReturnValueOnce(file.promise);
  onPhone();
  setShare({ canShare: () => true, share: vi.fn() });
  const dialog = await openDialog();
  const download = within(dialog).getByRole('button', {
    name: m.export_download(),
  });
  const share = within(dialog).getByRole('button', { name: m.export_share() });

  await waitFor(() =>
    expect(state.getScheduleExportPreview).toHaveBeenCalled(),
  );
  expect(state.getScheduleExportFile).not.toHaveBeenCalled();
  preview.resolve({ svg: '<svg/>', imageCount: 1 });
  await waitFor(() => expect(fileCalls()).toEqual([IMAGE_FILE_CALLS[0]]));
  expect(download).toBeDisabled();
  expect(share).toBeDisabled();

  file.resolve(png);
  await waitFor(() => expect(download).toBeEnabled());
  expect(share).toBeEnabled();
});

it('fetches the files again only once the changed preview settles', async () => {
  const dialog = await openDialog();
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );

  await chooseLayout(dialog, m.export_layout_phone());

  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeDisabled();
  await waitFor(() =>
    expect(fileCalls()).toEqual([
      ...IMAGE_FILE_CALLS.slice(0, 2),
      ...CARD_FILE_CALLS,
    ]),
  );
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );
});

it('shows Compartilhar only where the device can share the files', async () => {
  const canShare = vi.fn((data: ShareData) =>
    (data.files ?? []).every((file) => file.type === 'application/pdf'),
  );
  onPhone();
  setShare({ canShare, share: vi.fn() });
  const dialog = await openDialog();
  unfold({ dialog, group: m.export_group_send() });
  await chooseFile(dialog, m.export_file_pdf());

  expect(
    within(dialog).getByRole('button', { name: m.export_share() }),
  ).toBeVisible();
  await chooseFile(dialog, m.export_file_image());
  expect(
    within(dialog).queryByRole('button', { name: m.export_share() }),
  ).toBeNull();
});

it('offers Compartilhar on a phone only, never on a computer', async () => {
  setShare({ canShare: () => true, share: vi.fn() });
  const dialog = await openDialog();
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );

  expect(
    within(dialog).queryByRole('button', { name: m.export_share() }),
  ).toBeNull();
});

it('never offers Compartilhar for Excel, even where the phone would take it', async () => {
  onPhone();
  setShare({ canShare: () => true, share: vi.fn() });
  const dialog = await openDialog();
  expect(await shareButton(dialog)).toBeVisible();

  unfold({ dialog, group: m.export_group_send() });
  await chooseFile(dialog, m.export_file_excel());

  expect(
    within(dialog).queryByRole('button', { name: m.export_share() }),
  ).toBeNull();
  expect(
    within(dialog).getByRole('button', { name: m.export_download() }),
  ).toBeVisible();
});

it('shows no Compartilhar on a device without Web Share', async () => {
  const dialog = await openDialog();
  await waitFor(() =>
    expect(
      within(dialog).getByRole('button', { name: m.export_download() }),
    ).toBeEnabled(),
  );

  expect(
    within(dialog).queryByRole('button', { name: m.export_share() }),
  ).toBeNull();
});

async function shareButton(dialog: HTMLElement) {
  const button = within(dialog).getByRole('button', { name: m.export_share() });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

it('shares every image in one call, each named as a part', async () => {
  filePages({ images: 2 });
  const share = vi.fn(() => Promise.resolve());
  onPhone();
  setShare({ canShare: () => true, share });
  const dialog = await openDialog();

  fireEvent.click(await shareButton(dialog));

  expect(share).toHaveBeenCalledTimes(1);
  const [{ files }] = share.mock.calls[0] as unknown as [{ files: File[] }];
  const name = m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' });
  expect(files.map((file) => [file.name, file.type])).toEqual([
    [
      `${name} - ${m.export_file_part({ part: '1', count: '2' })}.png`,
      'image/png',
    ],
    [
      `${name} - ${m.export_file_part({ part: '2', count: '2' })}.png`,
      'image/png',
    ],
  ]);
  await waitFor(() =>
    expect(
      screen.queryByRole('dialog', { name: m.export_dialog_title() }),
    ).not.toBeInTheDocument(),
  );
});

it('shares the PDF as application/pdf', async () => {
  const share = vi.fn(() => Promise.resolve());
  onPhone();
  setShare({ canShare: () => true, share });
  const dialog = await openDialog();
  unfold({ dialog, group: m.export_group_send() });
  await chooseFile(dialog, m.export_file_pdf());

  fireEvent.click(await shareButton(dialog));

  const [{ files }] = share.mock.calls[0] as unknown as [{ files: File[] }];
  expect(files.map((file) => [file.name, file.type])).toEqual([
    [
      `${m.export_file_name({ ministry: 'Worship', cycle: 'Março 2027' })}.pdf`,
      'application/pdf',
    ],
  ]);
});

it('stays open, quietly, when the leader closes the share sheet', async () => {
  const share = vi.fn(() =>
    Promise.reject(new DOMException('cancelled', 'AbortError')),
  );
  onPhone();
  setShare({ canShare: () => true, share });
  const dialog = await openDialog();

  fireEvent.click(await shareButton(dialog));

  await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
  await act(() => Promise.resolve());
  expect(state.toastError).not.toHaveBeenCalled();
  expect(dialog).toBeVisible();
});

it('says so when sharing fails', async () => {
  const share = vi.fn(() => Promise.reject(new Error('denied')));
  onPhone();
  setShare({ canShare: () => true, share });
  const dialog = await openDialog();

  fireEvent.click(await shareButton(dialog));

  await waitFor(() =>
    expect(state.toastError).toHaveBeenCalledExactlyOnceWith(
      m.export_share_failed(),
    ),
  );
  expect(dialog).toBeVisible();
});

it('sums up the export in the footer: count, layout and dates', async () => {
  const dialog = await openDialog();

  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_summary({
        files: m.export_count_images_one(),
        format: m.export_layout_columns(),
        span: m.export_whole_cycle({ span: '01/01/2027 – 31/01/2027' }),
      }),
    ),
  );

  await chooseLayout(dialog, m.export_layout_phone());
  await chooseExportOption({
    dialog,
    setting: m.export_dates_label(),
    option: m.export_pick_dates(),
    apply: false,
  });
  // Not yet previewed: no summary that would not match the settings.
  expect(footerSummary(dialog)).toBeNull();
  await applyExportSettings({ dialog });
  await waitFor(() =>
    expect(footerSummary(dialog)).toHaveTextContent(
      m.export_summary({
        files: m.export_count_images_other({ count: '2' }),
        format: m.export_layout_phone(),
        span: '01/01/2027 – 31/01/2027',
      }),
    ),
  );
});
