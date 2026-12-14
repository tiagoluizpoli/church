import { now } from '@lunalabs/time';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Toaster } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showUndoToast } from '@/shared/components/undo-toast';
import { recordServerDate } from '@/shared/utils/server-clock';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const TEN_SECONDS_LATER = '2026-12-05T12:00:10.000Z';

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  render(<Toaster />);
});

afterEach(() => {
  vi.useRealTimers();
  recordServerDate({ header: undefined, receivedAt: now() });
});

interface ShowInput {
  recipients: string[];
  endsAt?: string;
  onUndo?: () => void;
}

function show({
  recipients,
  endsAt = TEN_SECONDS_LATER,
  onUndo = vi.fn(),
}: ShowInput) {
  act(() => {
    showUndoToast({
      message: 'Ana saiu e Bruno entrou.',
      recipients,
      endsAt,
      onUndo,
    });
  });
}

function advance(milliseconds: number) {
  act(() => {
    vi.advanceTimersByTime(milliseconds);
  });
}

describe('showUndoToast', () => {
  it('says what changed, who gets a notice and in how many seconds, with Desfazer', async () => {
    show({ recipients: ['Ana'] });

    expect(await screen.findByText('Ana saiu e Bruno entrou.')).toBeVisible();
    expect(
      screen.getByText('Ana recebe um aviso em 10 segundos.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  });

  it('counts the seconds down from the server window end, never a fixed length', async () => {
    show({ recipients: ['Ana', 'Bruno'], endsAt: '2026-12-05T12:00:04.000Z' });

    expect(
      await screen.findByText('Ana e Bruno recebem um aviso em 4 segundos.'),
    ).toBeVisible();
    advance(3000);
    expect(
      screen.getByText('Ana e Bruno recebem um aviso em 1 segundo.'),
    ).toBeVisible();
  });

  it('says nobody gets a notice when no one does', async () => {
    show({ recipients: [] });

    expect(await screen.findByText('Ninguém recebe aviso.')).toBeVisible();
  });

  it('lasts until the server window end, and no longer', async () => {
    show({ recipients: ['Ana'], endsAt: '2026-12-05T12:00:04.000Z' });
    await screen.findByText('Ana saiu e Bruno entrou.');

    advance(3500);
    expect(screen.getByText('Ana saiu e Bruno entrou.')).toBeVisible();

    advance(1000);
    await vi.waitFor(() =>
      expect(screen.queryByText('Ana saiu e Bruno entrou.')).toBeNull(),
    );
  });

  it('closes at the window end even while the pointer rests on it', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show({ recipients: ['Ana'], endsAt: '2026-12-05T12:00:04.000Z' });
    await user.hover(await screen.findByText('Ana saiu e Bruno entrou.'));

    advance(4500);
    await vi.waitFor(() =>
      expect(screen.queryByText('Ana saiu e Bruno entrou.')).toBeNull(),
    );
  });

  it('calls the undo callback when Desfazer is clicked', async () => {
    const onUndo = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    show({ recipients: ['Ana'], onUndo });

    await user.click(await screen.findByRole('button', { name: 'Desfazer' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it('counts from the server clock when the device clock runs ahead', async () => {
    // The server said it was NOW while this device reads a minute later.
    vi.setSystemTime(new Date(NOW.getTime() + 60_000));
    recordServerDate({
      header: NOW.toUTCString(),
      receivedAt: now(),
    });
    show({ recipients: ['Ana'] });

    expect(
      await screen.findByText('Ana recebe um aviso em 10 segundos.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeVisible();
    advance(5000);
    expect(screen.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  });

  it('trusts the device clock when it agrees with the server within a second', async () => {
    recordServerDate({
      header: new Date(NOW.getTime() - 900).toUTCString(),
      receivedAt: now(),
    });
    show({ recipients: ['Ana'], endsAt: '2026-12-05T12:00:04.000Z' });
    await screen.findByText('Ana saiu e Bruno entrou.');

    advance(4500);
    await vi.waitFor(() =>
      expect(screen.queryByText('Ana saiu e Bruno entrou.')).toBeNull(),
    );
  });
});
