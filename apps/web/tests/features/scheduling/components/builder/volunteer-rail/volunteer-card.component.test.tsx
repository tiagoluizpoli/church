import { overwriteGetLocale } from '@church/i18n/runtime';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  afterEach,
  beforeEach,
  beforeEach as beforeEachLocale,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { VolunteerCard } from '@/features/scheduling/components/builder/volunteer-rail/volunteer-card';
import type { VolunteerPoolItem } from '@/features/scheduling/hooks/use-volunteer-pool';
import { BROKEN_IMAGE_URL, stubImageLoading } from '@/tests/setup/fake-image';
import { renderWithProviders } from '@/tests/setup/render';
import type { AssigneeMembership } from '@/utils/format-assignee-role-label';

beforeEachLocale(() => overwriteGetLocale(() => 'en'));

function buildVolunteer(
  overrides: Partial<VolunteerPoolItem>,
): VolunteerPoolItem {
  return {
    volunteerId: 'volunteer-1',
    volunteerName: 'Local Leader',
    status: 'available',
    workloadCount: 0,
    ...overrides,
  };
}

function membership(
  overrides: Partial<AssigneeMembership>,
): AssigneeMembership {
  return {
    ministryAccessLevel: 'volunteer',
    ...overrides,
  };
}

function noop() {
  // Presence of onSelect is what mounts the Select-shift button; the click
  // target itself is exercised by the sidebar tests.
}

describe('VolunteerCard (T048)', () => {
  it('renders a Leader badge on a ministry Leader and none on a plain volunteer', () => {
    renderWithProviders(
      <div>
        <VolunteerCard
          volunteer={buildVolunteer({
            volunteerId: 'leader-1',
            volunteerName: 'Local Leader',
            membership: membership({ ministryAccessLevel: 'leader' }),
          })}
        />
        <VolunteerCard
          volunteer={buildVolunteer({
            volunteerId: 'volunteer-1',
            volunteerName: 'Local Volunteer',
            membership: membership({}),
          })}
        />
      </div>,
    );

    expect(screen.getByText('Local Leader')).toBeVisible();
    expect(screen.getByText('Local Volunteer')).toBeVisible();

    const badges = screen.getAllByTestId('assignee-role-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent('Ministry leader');
  });

  it('renders no role badge for a plain volunteer', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({ membership: membership({}) })}
      />,
    );

    expect(screen.queryByTestId('assignee-role-badge')).not.toBeInTheDocument();
  });

  it('renders no role badge when membership is not provided', () => {
    renderWithProviders(<VolunteerCard volunteer={buildVolunteer({})} />);

    expect(screen.queryByTestId('assignee-role-badge')).not.toBeInTheDocument();
  });

  it('hides the pointer-only drag grip from assistive tech instead of announcing a keyboard drag that does not exist (B-3)', () => {
    renderWithProviders(
      <VolunteerCard volunteer={buildVolunteer({})} onSelect={noop} />,
    );

    // dnd-kit registers no KeyboardSensor, and its `{...attributes}` announce
    // "to pick up a draggable item, press the space bar". Spreading them here
    // made the accessibility layer promise a gesture that never fires.
    const grip = screen.getByTestId('volunteer-card-grip');
    expect(grip).toHaveAttribute('aria-hidden', 'true');
    expect(grip).toHaveAttribute('tabindex', '-1');
    expect(grip).not.toHaveAttribute('aria-roledescription');
    expect(grip).not.toHaveAttribute('aria-describedby');
  });

  it('names the keyboard action after the volunteer, with the role, not just the truncated visible text (FR-013)', () => {
    renderWithProviders(
      <div>
        <VolunteerCard
          volunteer={buildVolunteer({
            volunteerId: 'leader-1',
            volunteerName: 'Local Leader',
            membership: membership({ ministryAccessLevel: 'leader' }),
          })}
          onSelect={noop}
        />
        <VolunteerCard
          volunteer={buildVolunteer({
            volunteerId: 'volunteer-1',
            volunteerName: 'Local Volunteer',
            membership: membership({}),
          })}
          onSelect={noop}
        />
      </div>,
    );

    const actions = screen.getAllByTestId('volunteer-select-shift');
    expect(actions[0]).toHaveAccessibleName(
      'Select shift for Local Leader, Ministry leader',
    );
    expect(actions[1]).toHaveAccessibleName('Select shift for Local Volunteer');
  });

  it('falls back to the full name when there is no role to disambiguate', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({
          volunteerName: 'John Doe',
          membership: membership({}),
        })}
        onSelect={noop}
      />,
    );

    expect(screen.getByTestId('volunteer-select-shift')).toHaveAccessibleName(
      'Select shift for John Doe',
    );
  });

  it('renders the recency block as two separate facts, with a never-served fallback', () => {
    renderWithProviders(
      <VolunteerCard volunteer={buildVolunteer({ workloadCount: 2 })} />,
    );

    expect(screen.getByText('never served')).toBeInTheDocument();
    expect(screen.getByText('2 this cycle')).toBeInTheDocument();
  });

  it('reports how long ago the volunteer last served', () => {
    const fiveWeeksAgo = new Date(
      Date.now() - 35 * 24 * 60 * 60 * 1000,
    ).toISOString();

    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({ lastServedAt: fiveWeeksAgo })}
      />,
    );

    expect(screen.getByText('last served 5 weeks ago')).toBeInTheDocument();
  });

  it('badges only the ideal pick', () => {
    renderWithProviders(
      <div>
        <VolunteerCard
          volunteer={buildVolunteer({ volunteerId: 'ideal-1' })}
          isIdeal
        />
        <VolunteerCard volunteer={buildVolunteer({ volunteerId: 'other-1' })} />
      </div>,
    );

    expect(screen.getAllByTestId('volunteer-ideal-badge')).toHaveLength(1);
  });

  it('exposes the Select-shift button as a pressed toggle when selected', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        isSelected
        onSelect={noop}
      />,
    );

    const button = screen.getByTestId('volunteer-select-shift');
    expect(button).toHaveTextContent('Selected');
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  it('drops the grip in overlay mode so the drag ghost carries no second drag target', () => {
    renderWithProviders(
      <VolunteerCard volunteer={buildVolunteer({})} isOverlay />,
    );

    expect(screen.queryByTestId('volunteer-card-grip')).not.toBeInTheDocument();
  });

  it('swaps Select shift for Pick me while a shift is focused and this card is assignable', async () => {
    const onAssignToFocused = vi.fn();
    const onSelect = vi.fn();
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        onSelect={onSelect}
        assignFit="ready"
        onAssignToFocused={onAssignToFocused}
      />,
    );

    expect(
      screen.queryByTestId('volunteer-select-shift'),
    ).not.toBeInTheDocument();
    const pickMe = screen.getByTestId('volunteer-pick-me');
    expect(pickMe).toHaveTextContent('Pick me');
    // WCAG 2.5.3: the accessible name starts with the visible label.
    expect(pickMe).toHaveAccessibleName(/^Pick me/);
    await userEvent.click(pickMe);

    expect(onAssignToFocused).toHaveBeenCalledWith('volunteer-1');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('shows the full volunteer name, not an abbreviation', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({ volunteerName: 'Ana Maria Almeida' })}
      />,
    );

    expect(screen.getByText('Ana Maria Almeida')).toBeVisible();
  });

  it('shows the full name on focus when the card shows a shortened one', async () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({ volunteerName: 'Ana Maria Almeida' })}
        displayName="Ana Almeida"
      />,
    );

    screen.getByRole('button', { name: 'Ana Almeida' }).focus();

    expect(await screen.findByText('Ana Maria Almeida')).toBeVisible();
  });

  it('fills Pick me only for the ideal ready pick', () => {
    const { rerender } = renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        assignFit="ready"
        onAssignToFocused={vi.fn()}
      />,
    );
    const outline = screen.getByTestId('volunteer-pick-me').className;
    rerender(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        isIdeal
        assignFit="ready"
        onAssignToFocused={vi.fn()}
      />,
    );

    expect(screen.getByTestId('volunteer-pick-me').className).not.toBe(outline);
    expect(outline).toMatch(/border/);
  });

  it('warns on Pick me when availability will demand an override', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        onSelect={noop}
        assignFit="unavailable"
        onAssignToFocused={vi.fn()}
      />,
    );

    // The rail must not present the riskiest pick as the frictionless one:
    // the reason is coming either way, so the button says so beforehand.
    const pickMe = screen.getByTestId('volunteer-pick-me');
    expect(pickMe).toHaveAttribute('data-assign-fit', 'unavailable');
    expect(pickMe).toHaveAccessibleName(
      'Pick me — assign Local Leader to this role — Not available for this shift — confirmation required',
    );
  });

  it('keeps Select shift when the card is not assignable to the focused shift', () => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({})}
        onSelect={noop}
        onAssignToFocused={vi.fn()}
      />,
    );

    expect(screen.getByTestId('volunteer-select-shift')).toBeVisible();
    expect(screen.queryByTestId('volunteer-pick-me')).not.toBeInTheDocument();
  });
});

describe('VolunteerCard photo', () => {
  const PHOTO = 'https://storage.test/ana.webp';
  const BROKEN = BROKEN_IMAGE_URL;

  beforeEach(() => stubImageLoading({ broken: [BROKEN_IMAGE_URL] }));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['in the rail', false],
    ['as the drag preview', true],
  ])('shows the photo %s, decorative and not draggable', async (_, overlay) => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({ volunteerName: 'Ana', photoUrl: PHOTO })}
        isOverlay={overlay}
      />,
    );

    const card = screen.getByTestId('volunteer-card');
    await waitFor(() =>
      expect(card.querySelector('img')).toHaveAttribute('src', PHOTO),
    );
    expect(card.querySelector('img')).toHaveAttribute('alt', '');
    expect(card.querySelector('img')).toHaveAttribute('draggable', 'false');
    expect(card.querySelector('[data-slot="avatar"]')).toHaveClass(
      'rounded-full',
    );
  });

  it.each([
    ['there is no photo', null],
    ['the image fails to load', BROKEN],
  ])('shows the initials when %s', async (_case, photoUrl) => {
    renderWithProviders(
      <VolunteerCard
        volunteer={buildVolunteer({
          volunteerName: 'Bruno Costa',
          photoUrl,
        })}
      />,
    );

    const card = screen.getByTestId('volunteer-card');
    // The stubbed image answers in a microtask.
    await act(() => Promise.resolve());
    expect(within(card).getByText('BC')).toBeInTheDocument();
    expect(card.querySelector('img')).toBeNull();
  });

  it('brings the initials back when the photo goes from a card on screen', async () => {
    const cardWith = (photoUrl: string | null) => (
      <VolunteerCard
        volunteer={buildVolunteer({
          volunteerName: 'Bruno Costa',
          photoUrl,
        })}
      />
    );
    const { rerender } = renderWithProviders(cardWith(PHOTO));
    const card = screen.getByTestId('volunteer-card');
    await waitFor(() => expect(card.querySelector('img')).not.toBeNull());

    rerender(cardWith(null));

    expect(await within(card).findByText('BC')).toBeInTheDocument();
    expect(card.querySelector('img')).toBeNull();
  });
});
