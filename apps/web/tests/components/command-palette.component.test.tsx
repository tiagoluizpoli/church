import { m } from '@church/i18n/messages';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandPalette } from '@/components/command-palette';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { callerCapabilitiesState } from '@/tests/setup/caller-capabilities';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: { children: ReactNode; to: string }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/shared/hooks/use-caller-capabilities', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/shared/hooks/use-caller-capabilities')
  >()),
  useCallerCapabilities: vi.fn(),
}));

// The desktop dialog path (isDesktop === true) is what search.spec.ts drove
// via a real 1280px viewport — pin the same width here.
window.matchMedia = ((query: string) => ({
  matches: query.includes('min-width'),
  media: query,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
})) as unknown as typeof window.matchMedia;

const mockedUseCallerCapabilities = vi.mocked(useCallerCapabilities);

describe('CommandPalette (#219, right-sized from search.spec.ts)', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('filters commands by query and shows a "Go to X" link for each match', async () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    const onOpenChange = vi.fn();
    render(<CommandPalette open onOpenChange={onOpenChange} />);

    const input = screen.getByPlaceholderText(m.shell_search_placeholder());
    await waitFor(() => expect(input).toHaveFocus());

    const user = userEvent.setup();
    await user.type(input, m.nav_home().toLowerCase());

    const resultLink = screen.getByRole('link', {
      name: new RegExp(m.shell_search_go_to({ label: m.nav_home() })),
    });
    expect(resultLink).toBeVisible();
    expect(resultLink).toHaveAttribute('href', '/app');
    expect(
      screen.queryByRole('link', {
        name: new RegExp(m.shell_search_go_to({ label: m.nav_availability() })),
      }),
    ).not.toBeInTheDocument();
  });

  it('shows "No results found" when the query matches nothing', async () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    render(<CommandPalette open onOpenChange={vi.fn()} />);

    const user = userEvent.setup();
    await user.type(
      screen.getByPlaceholderText(m.shell_search_placeholder()),
      'nonexistent-command',
    );

    expect(screen.getByText(m.shell_search_no_results())).toBeVisible();
  });

  it('closes and navigates when a result is clicked', async () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    const onOpenChange = vi.fn();
    render(<CommandPalette open onOpenChange={onOpenChange} />);

    const user = userEvent.setup();
    await user.click(
      screen.getByRole('link', {
        name: new RegExp(m.shell_search_go_to({ label: m.nav_home() })),
      }),
    );

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closes on Escape', async () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    const onOpenChange = vi.fn();
    render(<CommandPalette open onOpenChange={onOpenChange} />);

    const user = userEvent.setup();
    await user.keyboard('{Escape}');

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('only lists Scheduling for a caller who can see it', async () => {
    mockedUseCallerCapabilities.mockReturnValue(
      callerCapabilitiesState({ isChurchAdmin: true }),
    );
    render(<CommandPalette open onOpenChange={vi.fn()} />);

    expect(
      screen.getByRole('link', {
        name: new RegExp(
          m.shell_search_go_to({ label: m.shell_search_scheduling() }),
        ),
      }),
    ).toBeVisible();
  });

  it.each([
    ['a Ministry leader', { leadsMinistries: true }, true],
    ['a Volunteer who leads nothing', { hasVolunteerMembership: true }, false],
    ['a plain Church Member', {}, false],
    [
      'an admin still loading',
      { isChurchAdmin: true, isResolving: true },
      false,
    ],
  ])('lists Scheduling only where it is held: %s', (_who, persona, listed) => {
    mockedUseCallerCapabilities.mockReturnValue(
      callerCapabilitiesState(persona),
    );
    render(<CommandPalette open onOpenChange={vi.fn()} />);

    const scheduling = screen.queryByRole('link', {
      name: new RegExp(
        m.shell_search_go_to({ label: m.shell_search_scheduling() }),
      ),
    });
    expect(Boolean(scheduling)).toBe(listed);
  });

  it.each([
    [
      'an Owner or Admin',
      { isChurchAdmin: true, hasVolunteerMembership: true },
    ],
    ['a Ministry leader', { leadsMinistries: true }],
    ['a Volunteer', { hasVolunteerMembership: true }],
    ['a plain Church Member', {}],
  ])('lists Início alone while Scheduling is off: %s', (_who, persona) => {
    mockedUseCallerCapabilities.mockReturnValue(
      callerCapabilitiesState({ ...persona, schedulingOff: true }),
    );
    render(<CommandPalette open onOpenChange={vi.fn()} />);

    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/app']);
  });

  it('keeps Disponibilidade for a plain Church Member while Scheduling is on', () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    render(<CommandPalette open onOpenChange={vi.fn()} />);

    expect(
      screen.getAllByRole('link').map((link) => link.getAttribute('href')),
    ).toEqual(['/app', '/app/availability']);
  });

  it('renders nothing when closed', () => {
    mockedUseCallerCapabilities.mockReturnValue(callerCapabilitiesState());
    const { container } = render(
      <CommandPalette open={false} onOpenChange={vi.fn()} />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
