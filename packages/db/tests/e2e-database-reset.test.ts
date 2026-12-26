import pg from 'pg';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLocalMode } from './shared-services-env';
import { resetE2eDatabase } from '@/e2e-database-reset';

const E2E_URL =
  'postgresql://postgres:postgres@localhost:5444/church_develop_e2e';
const DEVELOPMENT_URL = 'postgresql://postgres:postgres@localhost:5444/church';

function resetEnv(): void {
  delete process.env.CHURCH_EXEC_PURPOSE;
  delete process.env.DATABASE_URL;
  delete process.env.DEVELOPMENT_DATABASE_URL;
  delete process.env.CHURCH_WORKTREE;
}

/** Every refusal happens before a pool exists, so no database is touched. */
describe('resetE2eDatabase target resolution', () => {
  beforeEach(stubLocalMode);

  afterEach(() => {
    resetEnv();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('refuses to run without the e2e purpose', async () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.DATABASE_URL = DEVELOPMENT_URL;

    await expect(resetE2eDatabase()).rejects.toThrow(
      /requires CHURCH_EXEC_PURPOSE=e2e/,
    );
  });

  it('refuses to target the development database', async () => {
    process.env.CHURCH_EXEC_PURPOSE = 'e2e';
    process.env.DATABASE_URL = DEVELOPMENT_URL;
    process.env.DEVELOPMENT_DATABASE_URL = DEVELOPMENT_URL;
    process.env.CHURCH_WORKTREE = 'develop';

    await expect(resetE2eDatabase()).rejects.toThrow(
      /may not target the development database/,
    );
  });

  it('refuses an unmanaged database', async () => {
    process.env.CHURCH_EXEC_PURPOSE = 'e2e';
    process.env.DATABASE_URL =
      'postgresql://postgres:postgres@localhost:5444/postgres';
    process.env.DEVELOPMENT_DATABASE_URL = DEVELOPMENT_URL;
    process.env.CHURCH_WORKTREE = 'develop';

    await expect(resetE2eDatabase()).rejects.toThrow(
      /is outside the managed "church" namespace/,
    );
  });
});

/** What the reset sends the E2E database, with no server behind the pool. */
describe('resetE2eDatabase truncation', () => {
  beforeEach(stubLocalMode);

  afterEach(() => {
    resetEnv();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('empties every table but the Price Table and the Terms versions, platform data a migration wrote once', async () => {
    process.env.CHURCH_EXEC_PURPOSE = 'e2e';
    process.env.DATABASE_URL = E2E_URL;
    process.env.CHURCH_WORKTREE = 'develop';
    const sent: string[] = [];
    vi.spyOn(pg.Pool.prototype, 'query').mockImplementation(((text: string) => {
      sent.push(text);
      return Promise.resolve({
        rows: [
          'church',
          'price_table',
          'terms_version',
          'terms_acceptance',
          'module_trial',
        ].map((tablename) => ({
          tablename,
        })),
      });
    }) as never);
    vi.spyOn(pg.Pool.prototype, 'end').mockResolvedValue(undefined as never);

    await resetE2eDatabase();

    expect(sent.slice(1)).toEqual([
      'TRUNCATE TABLE "church", "terms_acceptance", "module_trial" RESTART IDENTITY CASCADE',
    ]);
  });
});
