import { describe, expect, it } from 'vitest';
import { showingSetupErrors } from '@/global-setup-error';

describe('showingSetupErrors', () => {
  it('returns what the setup returns', async () => {
    await expect(showingSetupErrors(async () => 'teardown')).resolves.toBe(
      'teardown',
    );
  });

  it('keeps the message and drops the frames and cause Vitest cannot format', async () => {
    const failure = await showingSetupErrors(async () => {
      throw new Error('run db:bootstrap', { cause: new Error('inner') });
    }).catch((error: unknown) => error);

    const { message, stack, cause } = failure as Error;
    expect(message).toBe('run db:bootstrap');
    expect(stack).toBe('Error: run db:bootstrap');
    expect(cause).toBeUndefined();
  });
});
