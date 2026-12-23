import type { FastifyRequest } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { requireSession } from '@/modules/core/api/auth/require-session';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import { RefusalError } from '@/shared/api/utils/refusal-error';

const request = () =>
  ({
    headers: { cookie: 'session=marta' },
    userId: UserId.from(''),
  }) as unknown as FastifyRequest;

describe('requireSession', () => {
  it('names the signed-in User on the request, for the error handler', async () => {
    const signedIn = request();
    const lookup = vi
      .fn()
      .mockResolvedValue({ userId: 'marta', activeOrganizationId: null });

    await requireSession({
      sessionGateway: { lookup, setActiveChurch: vi.fn() },
      request: signedIn,
    });

    expect(signedIn.userId).toBe('marta');
  });

  it('refuses with 401 and names nobody without a session', async () => {
    const anonymous = request();
    const lookup = vi.fn().mockResolvedValue(null);

    await expect(
      requireSession({
        sessionGateway: { lookup, setActiveChurch: vi.fn() },
        request: anonymous,
      }),
    ).rejects.toBeInstanceOf(RefusalError);
    expect(anonymous.userId).toBe('');
  });
});
