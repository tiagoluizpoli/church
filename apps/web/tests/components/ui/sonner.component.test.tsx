import { act, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/ui/sonner';

const theme = vi.hoisted(() => ({ resolvedTheme: 'light' }));

vi.mock('next-themes', () => ({
  useTheme: () => ({ theme: theme.resolvedTheme, ...theme }),
}));

async function successToaster() {
  render(<Toaster richColors />);
  act(() => {
    toast.success('Saved');
  });
  const text = await screen.findByText('Saved');
  return text.closest<HTMLElement>('[data-sonner-toaster]');
}

describe('Toaster', () => {
  it.each([
    ['light', 'var(--color-green-700)'],
    ['dark', ''],
  ])('sets the success text in the %s theme (#1987)', async (name, color) => {
    theme.resolvedTheme = name;

    const toaster = await successToaster();

    expect(toaster?.style.getPropertyValue('--success-text')).toBe(color);
  });
});
