import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RetryAlert } from '@/shared/components/retry-alert';

describe('RetryAlert', () => {
  it('retries, and is a 44px target only below md', async () => {
    const onRetry = vi.fn();
    render(<RetryAlert message="Falhou." testId="failed" onRetry={onRetry} />);

    const button = screen.getByRole('button');
    await userEvent.click(button);

    expect(onRetry).toHaveBeenCalledOnce();
    expect(button).toHaveClass('max-md:min-h-11', 'h-7');
  });
});
