import { overwriteGetLocale } from '@church/i18n/runtime';
import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextShiftTeam } from '@/features/scheduling/components/home/next-shift-team';
import { BROKEN_IMAGE_URL, stubImageLoading } from '@/tests/setup/fake-image';
import { renderWithProviders } from '@/tests/setup/render';

const api = vi.hoisted(() => ({ getAssignmentDetail: vi.fn() }));
vi.mock('@/utils/api-instances', () => ({ volunteerApi: api }));

const PHOTO = 'https://storage.test/joao.webp';

interface Person {
  name: string | null;
  isYou: boolean;
  photoUrl: string | null;
}

function person({
  name,
  photoUrl = null,
}: Pick<Person, 'name'> & Partial<Pick<Person, 'photoUrl'>>): Person {
  return { name, isYou: false, photoUrl };
}

function renderTeam(people: Person[]) {
  api.getAssignmentDetail.mockResolvedValue({
    roster: [{ people }],
    leaderName: null,
  });
  return renderWithProviders(
    <NextShiftTeam assignmentId="a-1" churchId="c-1" userId="u-1" />,
  );
}

/** The faces, in order; the names beside them are read, the faces are not. */
async function faces(container: HTMLElement) {
  await screen.findByText(/Serving with you/);
  // The stubbed image answers in a microtask.
  await act(() => Promise.resolve());
  return [...(container.querySelector('[aria-hidden]')?.children ?? [])];
}

beforeEach(() => {
  overwriteGetLocale(() => 'en');
  localStorage.clear();
  stubImageLoading({ broken: [BROKEN_IMAGE_URL] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('NextShiftTeam faces', () => {
  it('shows a teammate’s photo, decorative, in the square face', async () => {
    const { container } = renderTeam([
      person({ name: 'Joao Pereira', photoUrl: PHOTO }),
    ]);

    const [face] = await faces(container);

    await waitFor(() =>
      expect(face?.querySelector('img')).toHaveAttribute('src', PHOTO),
    );
    expect(face?.querySelector('img')).toHaveAttribute('alt', '');
    expect(face).toHaveClass('rounded-md', 'size-8');
    expect(face).not.toHaveClass('rounded-full');
    // Opaque, so the face it overlaps doesn't show through the initials.
    expect(face).toHaveClass('bg-(--card)');
    expect(face?.querySelector('img')).toHaveClass('rounded-md');
    expect(face).not.toHaveTextContent('JP');
  });

  it('shows the initials with no photo and when the image fails to load', async () => {
    const { container } = renderTeam([
      person({ name: 'Ana Lima' }),
      person({
        name: 'Bruno Costa',
        photoUrl: BROKEN_IMAGE_URL,
      }),
    ]);

    const shown = await faces(container);

    expect(shown.map((face) => face.textContent)).toEqual(['AL', 'BC']);
    expect(container.querySelector('img')).toBeNull();
  });

  it('keeps a teammate who deleted their account as a blank face', async () => {
    const { container } = renderTeam([person({ name: null })]);

    const [face] = await faces(container);

    expect(face).toBeEmptyDOMElement();
    // Positioned like the others, so the face before it doesn't cover its edge.
    expect(face).toHaveClass('radius-control', 'bg-muted', 'relative');
  });
});
