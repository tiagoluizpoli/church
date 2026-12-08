import { m } from '@church/i18n/messages';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MinistrySelect } from '@/shared/components/ministry-select';

const MINISTRIES = [
  { id: 'kids', name: 'Kids' },
  { id: 'louvor', name: 'Louvor' },
  { id: 'recepcao', name: 'Recepção' },
];
const BROAD = [
  { value: 'all', label: 'Todos os ministérios' },
  { value: 'none', label: 'Sem ministério' },
];

async function openAndSearch(query: string) {
  const user = userEvent.setup();
  const onValueChange = vi.fn();
  render(
    <MinistrySelect
      aria-label="Ministério"
      ministries={MINISTRIES}
      broadOptions={BROAD}
      value="all"
      onValueChange={onValueChange}
    />,
  );
  await user.click(screen.getByRole('combobox', { name: 'Ministério' }));
  const search = await screen.findByRole('combobox', {
    name: m.ministry_select_search(),
  });
  await waitFor(() => expect(search).toHaveFocus());
  await user.type(search, query);
  const listbox = await screen.findByRole('listbox');
  return { user, listbox, onValueChange };
}

const texts = (scope: HTMLElement) =>
  within(scope)
    .getAllByRole('option')
    .map((option) => option.textContent);

describe('MinistrySelect', () => {
  it('keeps the broad choices listed and set apart while the search filters the Ministries', async () => {
    const { listbox } = await openAndSearch('recep');

    await waitFor(() =>
      expect(texts(listbox)).toEqual([
        'Todos os ministérios',
        'Sem ministério',
        'Recepção',
      ]),
    );
    const [broad, ministries] = within(listbox).getAllByRole('group');
    expect(texts(broad)).toEqual(['Todos os ministérios', 'Sem ministério']);
    expect(texts(ministries)).toEqual(['Recepção']);
    expect(within(listbox).getAllByRole('separator')).toHaveLength(1);
    expect(screen.queryByText(m.ministry_select_empty())).toBeNull();
  });

  it('says no Ministry matched under the broad choices, which stay pickable', async () => {
    const { user, listbox, onValueChange } = await openAndSearch('zzz');

    await waitFor(() =>
      expect(texts(listbox)).toEqual([
        'Todos os ministérios',
        'Sem ministério',
      ]),
    );
    expect(screen.getByText(m.ministry_select_empty())).toBeVisible();
    await user.click(screen.getByRole('option', { name: 'Sem ministério' }));
    expect(onValueChange).toHaveBeenCalledWith('none');
  });

  it('says no Ministry matched when there are no broad choices', async () => {
    const user = userEvent.setup();
    render(
      <MinistrySelect
        aria-label="Ministério"
        ministries={MINISTRIES}
        value={undefined}
        onValueChange={vi.fn()}
      />,
    );
    await user.click(screen.getByRole('combobox', { name: 'Ministério' }));
    await user.type(
      await screen.findByRole('combobox', { name: m.ministry_select_search() }),
      'zzz',
    );
    expect(await screen.findByText(m.ministry_select_empty())).toBeVisible();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
  });
});
