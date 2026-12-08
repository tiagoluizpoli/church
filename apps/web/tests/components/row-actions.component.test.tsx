import { m } from '@church/i18n/messages';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  RowActions,
  RowActionsMenu,
  RowViewAction,
} from '@/components/row-actions';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';

/** Stands in for the router's Link: RowViewAction fills in the icon and the name. */
function PlainLink(props: ComponentProps<'a'>) {
  return <a {...props} />;
}

describe('RowActions', () => {
  it('ends a row with the eye that opens the record, then the ⋯ menu last', async () => {
    const user = userEvent.setup();
    const resend = vi.fn();
    render(
      <RowActions>
        <RowViewAction
          label="Ver Ana Souza"
          render={<PlainLink href="/app/people/mem-1" />}
        />
        <RowActionsMenu label="Ações para Ana Souza">
          <DropdownMenuItem onClick={resend}>Reenviar</DropdownMenuItem>
        </RowActionsMenu>
      </RowActions>,
    );

    const view = screen.getByRole('link', { name: 'Ver Ana Souza' });
    expect(view).toHaveAttribute('href', '/app/people/mem-1');
    // An icon button: the name lives in the aria-label, never as visible text.
    expect(view).toHaveTextContent('');
    expect(view.querySelector('svg')).not.toBeNull();
    const menu = screen.getByRole('button', { name: 'Ações para Ana Souza' });
    const group = view.parentElement as HTMLElement;
    expect([...group.children]).toEqual([view, menu]);
    expect(group).toHaveClass('justify-end');

    await user.hover(view);
    const tip = await screen.findByText(m.row_actions_view());
    expect(tip.closest('[data-slot="tooltip-content"]')).not.toBeNull();

    await user.click(menu);
    await user.click(await screen.findByRole('menuitem', { name: 'Reenviar' }));
    expect(resend).toHaveBeenCalledOnce();
  });

  it('shows only the eye when a row has no other action', () => {
    render(
      <RowActions>
        <RowViewAction label="Ver Bia" render={<PlainLink href="/x" />} />
      </RowActions>,
    );
    const view = screen.getByRole('link', { name: 'Ver Bia' });
    expect(
      within(view.parentElement as HTMLElement).queryByRole('button'),
    ).toBeNull();
  });
});
