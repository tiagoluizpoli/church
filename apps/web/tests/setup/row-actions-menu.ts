import { m } from '@church/i18n/messages';
import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

interface ChooseRowActionInput {
  user: UserEvent;
  /** The record the row names, as the ⋯ trigger's "Ações de {name}" says it. */
  record: string;
  /** The menu item's text. */
  action: string;
}

/** Opens a row's ⋯ menu (the first copy: the phone card's, both are in the DOM) and picks an action. */
export async function chooseRowAction({
  user,
  record,
  action,
}: ChooseRowActionInput): Promise<void> {
  const [trigger] = await screen.findAllByRole('button', {
    name: m.row_actions_menu_label({ name: record }),
  });
  await user.click(trigger as HTMLElement);
  await user.click(await screen.findByRole('menuitem', { name: action }));
}
