import { m } from '@church/i18n/messages';
import { overwriteGetLocale } from '@church/i18n/runtime';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  beforeEach as beforeEachLocale,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { SuggestionList } from '@/features/scheduling/components/builder/assignment/suggestion-list';
import type { SuggestedVolunteer } from '@/features/scheduling/utils/builder/cycle-builder-candidate.types';

beforeEachLocale(() => overwriteGetLocale(() => 'en'));

function make(overrides: Partial<SuggestedVolunteer>): SuggestedVolunteer {
  return {
    id: 'volunteer-1',
    name: 'Volunteer',
    status: 'available',
    workloadCount: 0,
    ...overrides,
  };
}

describe('SuggestionList (T118)', () => {
  it('renders "No suggestions" when empty', () => {
    render(<SuggestionList suggestions={[]} onAssign={vi.fn()} />);
    expect(screen.getByText(/no suggestions/i)).toBeVisible();
    expect(screen.queryByTestId('suggestion-list')).not.toBeInTheDocument();
  });

  it('renders up to 5 suggestions', () => {
    const suggestions = [
      make({ id: '1', name: 'A A', status: 'available' }),
      make({ id: '2', name: 'B B', status: 'available' }),
      make({ id: '3', name: 'C C', status: 'available' }),
      make({ id: '4', name: 'D D', status: 'available' }),
    ];
    render(<SuggestionList suggestions={suggestions} onAssign={vi.fn()} />);
    expect(screen.getAllByTestId('suggestion-option')).toHaveLength(4);
  });

  it('calls onAssign when a candidate row is clicked', async () => {
    const user = userEvent.setup();
    const onAssign = vi.fn();
    render(
      <SuggestionList
        suggestions={[
          make({ id: 'vol-1', name: 'Grace Hopper', status: 'available' }),
        ]}
        onAssign={onAssign}
      />,
    );
    await user.click(screen.getByTestId('suggestion-option'));
    expect(onAssign).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'vol-1' }),
    );
  });

  it('shows More candidates only beyond the five directly visible recommendations', () => {
    const fiveSuggestions = Array.from({ length: 5 }, (_, index) =>
      make({ id: `${index}`, name: `Volunteer ${index}`, status: 'available' }),
    );
    const { rerender } = render(
      <SuggestionList
        suggestions={fiveSuggestions}
        highlightTop
        onAssign={vi.fn()}
      />,
    );

    expect(
      screen
        .getAllByTestId('suggestion-option')
        .filter((option) => option.closest('details') === null),
    ).toHaveLength(5);
    expect(screen.queryByText(/More candidates/i)).not.toBeInTheDocument();

    rerender(
      <SuggestionList
        suggestions={[
          ...fiveSuggestions,
          make({ id: '5', name: 'Volunteer 5', status: 'available' }),
        ]}
        highlightTop
        onAssign={vi.fn()}
      />,
    );

    expect(
      screen
        .getAllByTestId('suggestion-option')
        .filter((option) => option.closest('details') === null),
    ).toHaveLength(5);
    expect(screen.getByText('More candidates (1)')).toBeVisible();
  });

  it('uses a semantic availability treatment with a visible label', () => {
    render(
      <SuggestionList
        suggestions={[
          make({
            id: 'available',
            name: 'Available Person',
            status: 'available',
          }),
          make({
            id: 'response',
            name: 'Waiting Person',
            status: 'needs_response',
          }),
          make({ id: 'conflict', name: 'Conflict Person', status: 'conflict' }),
        ]}
        onAssign={vi.fn()}
      />,
    );

    expect(screen.getByTestId('suggestion-status-available')).toHaveTextContent(
      m.builder_state_available(),
    );
    expect(
      screen.getByTestId('suggestion-status-needs_response'),
    ).toHaveTextContent('Needs response');
    expect(screen.getByTestId('suggestion-status-conflict')).toHaveTextContent(
      'Override required',
    );
  });

  it('uses an amber availability treatment for partial suggestions', () => {
    render(
      <SuggestionList
        suggestions={[make({ id: '1', name: 'Partial P', status: 'partial' })]}
        onAssign={vi.fn()}
      />,
    );
    const status = screen.getByTestId('suggestion-status-partial');
    expect(status).toHaveTextContent('Partial availability');
    expect(status).toHaveClass('builder-fit-unavailable');
  });

  it('renders a Leader badge only on a ministry Leader suggestion (FR-013)', () => {
    render(
      <SuggestionList
        suggestions={[
          make({
            id: '1',
            name: 'Local Leader',
            status: 'available',
            membership: { ministryAccessLevel: 'leader' },
          }),
          make({
            id: '2',
            name: 'Plain Volunteer',
            status: 'available',
            membership: { ministryAccessLevel: 'volunteer' },
          }),
        ]}
        onAssign={vi.fn()}
      />,
    );
    const badges = screen.getAllByTestId('assignee-role-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent('Ministry leader');
  });
});
