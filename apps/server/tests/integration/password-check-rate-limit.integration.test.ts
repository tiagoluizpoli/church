import { createAuth } from '@church/auth';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb, truncateAll } from './repositories/setup';
import { BetterAuthRedemptionIdentityGateway } from '@/modules/core/infrastructure/services/better-auth-redemption-identity-gateway';

// Better Auth reads NODE_ENV once at import and turns its HTTP limiter on in
// production (3 sign-ins per 10 s per client IP), so it is set before imports.
vi.hoisted(() => {
  process.env.NODE_ENV = 'production';
});

const PASSWORD = 'correct horse battery staple';

// Built from the auth package, not the server's DI: production mode would
// also make the server's email wiring demand a real mail provider.
const auth = createAuth({ database: testDb });
const gateway = new BetterAuthRedemptionIdentityGateway({
  auth,
  createTransactionAuth: createAuth,
});

async function createPerson(): Promise<string> {
  const email = `person-${crypto.randomUUID().slice(0, 8)}@throttle.test`;
  await gateway.createAccount({ email, name: 'Person', password: PASSWORD });
  return email;
}

beforeEach(async () => {
  await truncateAll();
});

describe('password checks with the production limiter on', () => {
  it('runs with the production limiter enabled', async () => {
    expect((await auth.$context).rateLimit.enabled).toBe(true);
  });

  it('accepts two different people confirming in quick succession', async () => {
    const first = await createPerson();
    const second = await createPerson();

    for (let i = 0; i < 3; i++) {
      expect(
        await gateway.verifyPassword({ email: first, password: PASSWORD }),
      ).toBe(true);
    }
    expect(
      await gateway.verifyPassword({ email: second, password: PASSWORD }),
    ).toBe(true);
    expect(await gateway.signIn({ email: second, password: PASSWORD })).toEqual(
      expect.any(String),
    );
  });

  it('still reports a wrong password as wrong', async () => {
    const email = await createPerson();

    expect(
      await gateway.verifyPassword({ email, password: 'not it at all' }),
    ).toBe(false);
    expect(
      await gateway.signIn({ email, password: 'not it at all' }),
    ).toBeNull();
  });
});
