import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { MobileDrawer } from '@/components/mobile-drawer';

interface DrawerPageProps {
  /** Closing gives the focus to the page's title instead of the opener. */
  toTitle?: boolean;
}

function DrawerPage({ toTitle = false }: DrawerPageProps) {
  const [open, setOpen] = useState(false);
  const titleRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      {/* jsdom never ends the closing animation, and the drawer waits for it. */}
      <style>{'* { animation-name: none !important; }'}</style>
      <button ref={titleRef} type="button">
        Título
      </button>
      <button type="button" onClick={() => setOpen(true)}>
        Abrir
      </button>
      <MobileDrawer
        open={open}
        onOpenChange={setOpen}
        title="Menu"
        description="Opções"
        finalFocus={toTitle ? titleRef : undefined}
      >
        <button type="button">Dentro</button>
      </MobileDrawer>
    </>
  );
}

describe('MobileDrawer', () => {
  afterEach(cleanup);

  it('takes the focus in and gives it back to what opened it', async () => {
    const user = userEvent.setup();
    render(<DrawerPage />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toContainElement(
        document.activeElement as HTMLElement,
      ),
    );

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus(),
    );
  });

  it('gives the focus to the element it is told to', async () => {
    const user = userEvent.setup();
    render(<DrawerPage toTitle />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    await screen.findByRole('dialog');

    await user.keyboard('{Escape}');

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Título' })).toHaveFocus(),
    );
  });
});
