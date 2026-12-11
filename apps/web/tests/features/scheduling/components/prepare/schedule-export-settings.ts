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
  /** One or two ways, in priority order; empty keeps one part. */
  splits?: string[];
}

/** Separar's first level. */
export function splitSelect({ dialog }: ExportSplitInput) {
  return exportSetting({ dialog, setting: m.export_split_label() });
}

/** Separar's second level, once added. */
export function secondSplitSelect({ dialog }: ExportSplitInput) {
  return within(dialog).queryByRole('combobox', {
    name: m.export_split_second_label(),
  });
}

/** Sets Separar's levels, adding or removing the second, and previews it. */
export async function chooseSplits({ dialog, splits = [] }: ExportSplitInput) {
  const user = userEvent.setup();
  const [first, second] = splits;
  await chooseExportOption({
    dialog,
    setting: m.export_split_label(),
    option: first ?? m.export_split_none(),
    apply: false,
  });
  const remove = within(dialog).queryByRole('button', {
    name: m.export_split_remove_second(),
  });
  if (second) {
    if (!remove) {
      await user.click(
        within(dialog).getByRole('button', { name: m.export_split_add() }),
      );
    }
    await chooseExportOption({
      dialog,
      setting: m.export_split_second_label(),
      option: second,
      apply: false,
    });
  } else if (remove) {
    await user.click(remove);
  }
  await applyExportSettings({ dialog });
}

/** The ways Separar's first level offers, in order; leaves the list closed. */
export function splitOptions({ dialog }: ExportSplitInput) {
  return exportOptions({ dialog, setting: m.export_split_label() });
}

interface ExportPerInput {
  dialog: HTMLElement;
  /** Juntas, Por imagem or Por arquivo. */
  option: string;
  /** The Separar level whose tiles it is: 0 the first, 1 the second. */
  level?: number;
}

/** Picks how one Separar level's parts come out and previews it. */
export async function choosePer({ dialog, option, level = 0 }: ExportPerInput) {
  const user = userEvent.setup();
  const radio = within(dialog).getAllByRole('radio', { name: option })[level];
  await user.click(radio as HTMLElement);
  await applyExportSettings({ dialog });
}
