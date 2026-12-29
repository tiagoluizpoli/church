import { m } from '@church/i18n/messages';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChurchOpeningScreen } from '@/shared/components/church-opening-screen';

const CHURCH = {
  churchId: 'church-b',
  name: 'Igreja Semente',
  timezone: 'UTC',
  accessLevel: 'member' as const,
  isOwner: false,
  availableAreas: ['dashboard' as const],
  logoUrl: null,
  accentColor: '#2f855a',
  lastOpenedAt: null,
  locality: null,
};

describe('ChurchOpeningScreen', () => {
  it('says which Church is opening, as a status, with its initials when it has no logo', () => {
    render(
      <ChurchOpeningScreen
        church={CHURCH}
        stalled={false}
        onGiveUp={vi.fn()}
      />,
    );

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(
      m.church_opening({ churchName: 'Igreja Semente' }),
    );
    expect(status).toHaveTextContent('IS');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it("colours the screen with the Church's own accent", () => {
    render(
      <ChurchOpeningScreen
        church={CHURCH}
        stalled={false}
        onGiveUp={vi.fn()}
      />,
    );

    const opening = screen.getByTestId('church-opening-screen');
    // The trace round the logo reads it.
    expect(opening.style.getPropertyValue('--church-tint')).toBe('#2f855a');
  });

  it('offers a way back once the switch is taking too long', async () => {
    const onGiveUp = vi.fn();
    render(<ChurchOpeningScreen church={CHURCH} stalled onGiveUp={onGiveUp} />);

    expect(screen.getByText(m.church_opening_slow())).toBeVisible();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: m.church_opening_give_up() }));
    expect(onGiveUp).toHaveBeenCalledOnce();
  });

  it('keeps keyboard and screen reader off the app it covers, and gives it back after', () => {
    const app = document.createElement('div');
    app.id = 'app';
    document.body.append(app);

    const { unmount } = render(
      <ChurchOpeningScreen
        church={CHURCH}
        stalled={false}
        onGiveUp={vi.fn()}
      />,
    );

    expect(app).toHaveAttribute('inert');
    expect(screen.getByTestId('church-opening-screen')).toHaveFocus();
    unmount();
    expect(app).not.toHaveAttribute('inert');
    app.remove();
  });

  it('moves focus to the reload button once the switch stalls', () => {
    render(<ChurchOpeningScreen church={CHURCH} stalled onGiveUp={vi.fn()} />);

    expect(
      screen.getByRole('button', { name: m.church_opening_give_up() }),
    ).toHaveFocus();
  });
});
