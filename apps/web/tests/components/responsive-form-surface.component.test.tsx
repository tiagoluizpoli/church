import { m } from '@church/i18n/messages';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { waitForDialogFocus } from '@/tests/setup/dialog';

const mockUseMediaQuery = vi.fn();

vi.mock('@/hooks/use-media-query', () => ({
  useMediaQuery: (query: string) => mockUseMediaQuery(query),
}));

afterEach(() => {
  vi.clearAllMocks();
});

/** The callers' shape: a button of their own and a controlled surface. */
function Opener({
  removesOpener = false,
  inRegion = false,
}: {
  removesOpener?: boolean;
  inRegion?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  return (
    <main>
      <h1>Schedule</h1>
      <section aria-label="Access" tabIndex={inRegion ? -1 : undefined}>
        {removesOpener && done ? null : (
          <Button onClick={() => setOpen(true)}>Open</Button>
        )}
      </section>
      <ResponsiveFormSurface
        open={open}
        onOpenChange={setOpen}
        title="New Event"
        footer={
          <>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setOpen(false);
                setDone(true);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Input aria-label="Title" />
      </ResponsiveFormSurface>
    </main>
  );
}

function Nested() {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open</Button>
      <ResponsiveFormSurface open={open} onOpenChange={setOpen} title="Outer">
        <Button onClick={() => setInner(true)}>Deeper</Button>
        <ResponsiveFormSurface
          open={inner}
          onOpenChange={setInner}
          title="Inner"
        >
          <Input aria-label="Title" />
        </ResponsiveFormSurface>
      </ResponsiveFormSurface>
    </>
  );
}

describe('ResponsiveFormSurface', () => {
  describe.each([
    true,
    false,
  ])('focus after closing (desktop=%s)', (desktop) => {
    it.each([
      'Cancel',
      'Escape',
      'Save',
    ])('returns to the opener on %s', async (way) => {
      mockUseMediaQuery.mockReturnValue(desktop);
      const user = userEvent.setup();
      render(<Opener />);
      const opener = screen.getByRole('button', { name: 'Open' });

      await user.click(opener);
      await waitForDialogFocus();
      if (way === 'Escape') await user.keyboard('{Escape}');
      else await user.click(screen.getByRole('button', { name: way }));

      await waitFor(() => expect(opener).toHaveFocus());
    });

    it('returns to the control inside the surface that opened another', async () => {
      mockUseMediaQuery.mockReturnValue(desktop);
      const user = userEvent.setup();
      render(<Nested />);

      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitForDialogFocus();
      const deeper = screen.getByRole('button', { name: 'Deeper' });
      await user.click(deeper);
      await screen.findByRole('dialog', { name: 'Inner' });
      await waitForDialogFocus();
      await user.keyboard('{Escape}');

      await waitFor(() => expect(deeper).toHaveFocus());
    });

    it('goes to the page heading when the action removes the opener', async () => {
      mockUseMediaQuery.mockReturnValue(desktop);
      const user = userEvent.setup();
      render(<Opener removesOpener />);

      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitForDialogFocus();
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() =>
        expect(screen.getByRole('heading', { name: 'Schedule' })).toHaveFocus(),
      );
    });

    it('prefers a focusable region the removed opener was in', async () => {
      mockUseMediaQuery.mockReturnValue(desktop);
      const user = userEvent.setup();
      render(<Opener removesOpener inRegion />);

      await user.click(screen.getByRole('button', { name: 'Open' }));
      await waitForDialogFocus();
      await user.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() =>
        expect(screen.getByRole('region', { name: 'Access' })).toHaveFocus(),
      );
    });
  });

  it('renders the Dialog shell at a mocked desktop viewport', () => {
    mockUseMediaQuery.mockReturnValue(true);

    render(
      <ResponsiveFormSurface open onOpenChange={() => {}} title="New Event">
        <div data-testid="surface-children">Form body</div>
      </ResponsiveFormSurface>,
    );

    expect(
      document.querySelector('[data-slot="dialog-content"]'),
    ).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="drawer-popup"]'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('New Event')).toBeInTheDocument();
    expect(screen.getByTestId('surface-children')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.shell_close() }),
    ).toBeInTheDocument();
  });

  it('renders the Drawer shell at a mocked mobile viewport with identical children', () => {
    mockUseMediaQuery.mockReturnValue(false);

    render(
      <ResponsiveFormSurface open onOpenChange={() => {}} title="New Event">
        <div data-testid="surface-children">Form body</div>
      </ResponsiveFormSurface>,
    );

    expect(
      document.querySelector('[data-slot="drawer-popup"]'),
    ).toBeInTheDocument();
    expect(
      document.querySelector('[data-slot="dialog-content"]'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('New Event')).toBeInTheDocument();
    expect(screen.getByTestId('surface-children')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: m.shell_close() }),
    ).toBeInTheDocument();
  });

  it('renders the footer prop via DialogFooter on desktop, and via DrawerFooter outside the scroll region on mobile', () => {
    mockUseMediaQuery.mockReturnValue(true);

    const { unmount } = render(
      <ResponsiveFormSurface
        open
        onOpenChange={() => {}}
        title="New Event"
        footer={<Button>Save</Button>}
      >
        <div>Form body</div>
      </ResponsiveFormSurface>,
    );

    expect(
      document.querySelector('[data-slot="dialog-footer"]'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    unmount();

    mockUseMediaQuery.mockReturnValue(false);

    render(
      <ResponsiveFormSurface
        open
        onOpenChange={() => {}}
        title="New Event"
        footer={<Button>Save</Button>}
      >
        <div>Form body</div>
      </ResponsiveFormSurface>,
    );

    const footer = document.querySelector('[data-slot="drawer-footer"]');
    const scrollRegion = document.querySelector('.overflow-auto');
    expect(footer).toBeInTheDocument();
    expect(scrollRegion?.contains(footer)).toBe(false);
    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('bumps descendant Input/Button controls to the 44px touch size only on the Drawer (mobile) branch', () => {
    mockUseMediaQuery.mockReturnValue(true);

    const { unmount } = render(
      <ResponsiveFormSurface open onOpenChange={() => {}} title="New Event">
        <Input aria-label="Title" />
        <Button>Save</Button>
      </ResponsiveFormSurface>,
    );

    expect(screen.getByLabelText('Title').className).not.toContain('h-11');
    expect(
      screen.getByRole('button', { name: 'Save' }).className,
    ).not.toContain('h-11');
    unmount();

    mockUseMediaQuery.mockReturnValue(false);

    render(
      <ResponsiveFormSurface open onOpenChange={() => {}} title="New Event">
        <Input aria-label="Title" />
        <Button>Save</Button>
      </ResponsiveFormSurface>,
    );

    expect(screen.getByLabelText('Title').className).toContain('h-11');
    expect(screen.getByRole('button', { name: 'Save' }).className).toContain(
      'h-11',
    );
  });

  it('bumps footer-prop buttons to the 44px touch size on the Drawer (mobile) branch too', () => {
    mockUseMediaQuery.mockReturnValue(false);

    render(
      <ResponsiveFormSurface
        open
        onOpenChange={() => {}}
        title="New Event"
        footer={<Button>Save</Button>}
      >
        <div>Form body</div>
      </ResponsiveFormSurface>,
    );

    expect(screen.getByRole('button', { name: 'Save' }).className).toContain(
      'h-11',
    );
  });

  it.each([
    true,
    false,
  ])('closeDisabled holds Escape on every shell; otherwise Escape closes (desktop=%s)', async (desktop) => {
    mockUseMediaQuery.mockReturnValue(desktop);
    const onOpenChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <ResponsiveFormSurface
        open
        closeDisabled
        onOpenChange={onOpenChange}
        title="T"
      >
        <div>Body</div>
      </ResponsiveFormSurface>,
    );

    await user.keyboard('{Escape}');
    expect(onOpenChange).not.toHaveBeenCalled();

    rerender(
      <ResponsiveFormSurface open onOpenChange={onOpenChange} title="T">
        <div>Body</div>
      </ResponsiveFormSurface>,
    );
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
