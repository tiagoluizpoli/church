import { m } from '@church/i18n/messages';
import { fireEvent, screen, within } from '@testing-library/react';
import { unzipSync } from 'fflate';
import { vi } from 'vitest';

/** The question several files ask: "São N arquivos. Como você quer baixar?" */
export function downloadChoice(count: number) {
  return screen.findByRole('alertdialog', {
    name: m.export_download_choice_title({ count: String(count) }),
  });
}

interface AnswerDownloadInput {
  count: number;
  option: string;
}

/** Answers the question several files ask. */
export async function answerDownload({ count, option }: AnswerDownloadInput) {
  fireEvent.click(
    within(await downloadChoice(count)).getByRole('button', { name: option }),
  );
}

/** The file names inside the last file handed to the browser, a ZIP. */
export async function zippedNames() {
  const saved = vi.mocked(URL.createObjectURL).mock.calls.at(-1)?.[0];
  if (!(saved instanceof Blob)) throw new Error('nothing was saved');
  return Object.keys(unzipSync(new Uint8Array(await saved.arrayBuffer())));
}

/** A phone: every width query fails, so the export opens in the drawer. */
export function onPhone() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

interface UnfoldInput {
  dialog: HTMLElement;
  /** The group's title, such as Como enviar. */
  group: string;
}

/** On a phone, opens a folded settings group. */
export function unfold({ dialog, group }: UnfoldInput) {
  const trigger = within(dialog)
    .getAllByRole('button')
    .find((button) => button.textContent?.startsWith(group));
  if (!trigger) throw new Error(`no folded group ${group}`);
  fireEvent.click(trigger);
}
