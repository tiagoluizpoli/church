import { m } from '@church/i18n/messages';
import { screen, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

interface PersonMinistryMenuInput {
  user: UserEvent;
  ministry: string;
  name?: string;
}

/** Opens the ⋯ menu of one Ministry row on the person page and returns its items' names. */
export async function openPersonMinistryMenu({
  user,
  ministry,
  name = 'Ana Souza',
}: PersonMinistryMenuInput): Promise<string[]> {
  const table = await screen.findByRole('grid', {
    name: m.person_ministries_list_label({ name }),
  });
  const row = within(table).getByRole('row', { name: new RegExp(ministry) });
  await user.click(
    within(row).getByRole('button', {
      name: m.person_ministry_actions_label({ name, ministry }),
    }),
  );
  const items = await within(await screen.findByRole('menu')).findAllByRole(
    'menuitem',
  );
  return items.map((item) => item.textContent ?? '');
}

/** Opens a row's ⋯ menu and picks one of its items. */
export async function pickPersonMinistryAction({
  user,
  ministry,
  name,
  action,
}: PersonMinistryMenuInput & { action: string }): Promise<void> {
  await openPersonMinistryMenu({ user, ministry, name });
  await user.click(screen.getByRole('menuitem', { name: action }));
}
