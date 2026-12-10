import { m } from '@church/i18n/messages';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import { EXPORT_PREVIEW_PAUSE_MS } from '@/features/scheduling/components/prepare/schedule-export-preview';

interface ExportSettingInput {
  dialog: HTMLElement;
  /** The setting's label: Datas, Formato or Separar. */
  setting: string;
  option?: string;
  /** False leaves the preview on its earlier settings. */
  apply?: boolean;
}

/** The export dialog's select for one setting. */
export function exportSetting({ dialog, setting }: ExportSettingInput) {
  return within(dialog).getByRole('combobox', { name: setting });
}

interface ExportDialogInput {
  dialog: HTMLElement;
}

/** Waits out the pause after which the preview follows the settings. */
export async function applyExportSettings(_input: ExportDialogInput) {
  await act(
    () =>
      new Promise((resolve) => setTimeout(resolve, EXPORT_PREVIEW_PAUSE_MS)),
  );
}

/** Picks `option` in one of the export dialog's settings and previews it. */
export async function chooseExportOption({
  dialog,
  setting,
  option,
  apply = true,
}: ExportSettingInput) {
  const user = userEvent.setup();
  await user.click(exportSetting({ dialog, setting }));
  // Arquivo's options say what each gives after their name: "PDF · 1 PDF, 2 páginas".
  await user.click(
    await screen.findByRole('option', {
      name: (name) => name === option || name.startsWith(`${option} · `),
    }),
  );
  if (apply) await applyExportSettings({ dialog });
}

/** The options one setting offers, in order; leaves the list closed. */
export async function exportOptions({ dialog, setting }: ExportSettingInput) {
  const user = userEvent.setup();
  await user.click(exportSetting({ dialog, setting }));
  const names = (await screen.findAllByRole('option')).map(
    (option) => option.textContent,
  );
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryAllByRole('option')).toEqual([]));
  return names;
}

interface ExportSplitInput {
  dialog: HTMLElement;
  /** The ways to tick, in priority order, after clearing the list. */
  splits?: string[];
}

/** Separar's button: "Separar" and what it splits by. */
export function splitTrigger({ dialog }: ExportSplitInput) {
  return within(dialog).getByRole('button', {
    name: (name) => name.startsWith(`${m.export_split_label()} `),
  });
}

/** The ways the Separar list offers, in its order, each "1 Grupo" when ticked. */
async function readSplitList() {
  const clear = await screen.findByRole('button', {
    name: m.export_split_clear(),
  });
  const list = clear.closest('[data-slot="popover-content"]') as HTMLElement;
  return within(list)
    .getAllByRole('button')
    .filter((button) => button.hasAttribute('aria-pressed'));
}

async function closeSplitList({ dialog }: ExportSplitInput) {
  const user = userEvent.setup();
  await user.click(splitTrigger({ dialog }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: m.export_split_clear() }),
    ).toBeNull(),
  );
}

/** Clears Separar, ticks `splits` in order and previews it. */
export async function chooseSplits({ dialog, splits = [] }: ExportSplitInput) {
  const user = userEvent.setup();
  await user.click(splitTrigger({ dialog }));
  const clear = await screen.findByRole('button', {
    name: m.export_split_clear(),
  });
  if (!clear.hasAttribute('disabled')) await user.click(clear);
  for (const split of splits) {
    await user.click(
      screen.getByRole('button', { name: split, pressed: false }),
    );
  }
  await closeSplitList({ dialog });
  await applyExportSettings({ dialog });
}

/** The ways Separar offers, in order; leaves the list closed. */
export async function splitOptions({ dialog }: ExportSplitInput) {
  const user = userEvent.setup();
  await user.click(splitTrigger({ dialog }));
  const names = (await readSplitList()).map(
    (button) => button.textContent ?? '',
  );
  await closeSplitList({ dialog });
  return names;
}
