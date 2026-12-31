import { m } from '@church/i18n/messages';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CycleBand } from '@/features/scheduling/components/home/cycle-band';
import { renderWithProviders } from '@/tests/setup/render';

vi.mock('@/utils/api-instances', () => ({
  adminApi: {
    listSchedules: vi.fn().mockResolvedValue({
      schedules: [],
      counts: { ['to_prepare']: 0, asking: 0, assigning: 0, published: 1 },
    }),
    getCycleAnchors: vi.fn().mockResolvedValue({ current: null, next: null }),
  },
}));
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  Link: ({ children }: { children: React.ReactNode }) => (
    <a href="/">{children}</a>
  ),
}));

const props = { churchId: 'church-1', userId: 'user-1', scope: 'leader' };

describe('CycleBand', () => {
  it("names a leader's card by the stages and adds no total", async () => {
    renderWithProviders(<CycleBand {...props} showCycles={false} />);
    await screen.findByText(m.schedules_to_prepare());

    expect(
      screen.getByRole('heading', { name: m.home_cycle_band_stages() }),
    ).toBeVisible();
    expect(screen.queryByText(/em andamento/i)).not.toBeInTheDocument();
  });
});
