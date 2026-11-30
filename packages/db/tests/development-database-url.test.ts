import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SHARED_DATABASE_HOST,
  SHARED_DATABASE_SERVER,
  stubLocalMode,
  stubSharedServices,
} from './shared-services-env';
import { getDevelopmentDatabaseUrl } from '@/development-database-url';

const PRIMARY_URL = 'postgresql://postgres:postgres@localhost:5444/church';
const FEATURE_URL =
  'postgresql://postgres:postgres@localhost:5444/church_feature-x_dev';

function resetEnv(): void {
  delete process.env.CHURCH_EXEC_PURPOSE;
  delete process.env.DATABASE_URL;
  delete process.env.CHURCH_WORKTREE;
}

describe('getDevelopmentDatabaseUrl', () => {
  // Varlock injects the worktree's own CHURCH_WORKTREE and mode from
  // `.env.local`.
  beforeEach(() => {
    resetEnv();
    stubLocalMode();
  });

  afterEach(() => {
    resetEnv();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('resolves the primary worktree to the church database', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.DATABASE_URL = PRIMARY_URL;
    process.env.CHURCH_WORKTREE = 'develop';
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    expect(getDevelopmentDatabaseUrl()).toBe(PRIMARY_URL);
    expect(logSpy).toHaveBeenCalledWith(
      'purpose=development worktree=develop host=localhost port=5444 database=church',
    );
    const loggedLine = logSpy.mock.calls[0]?.[0] as string;
    expect(loggedLine).not.toContain('postgres:postgres');
  });

  it('resolves a declared feature worktree to its own development database', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.DATABASE_URL = FEATURE_URL;
    process.env.CHURCH_WORKTREE = 'feature-x';
    vi.spyOn(console, 'log').mockImplementation(() => {});

    expect(getDevelopmentDatabaseUrl()).toBe(FEATURE_URL);
  });

  it("refuses a feature worktree pointed at the primary worktree's database", () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.DATABASE_URL = PRIMARY_URL;
    process.env.CHURCH_WORKTREE = 'feature-x';

    expect(() => getDevelopmentDatabaseUrl()).toThrow(
      /does not match the expected "church_feature-x_dev"/,
    );
  });

  // `env:local` declares CHURCH_WORKTREE in every checkout, the primary
  // included; there is no git-derived fallback identity.
  it('refuses a checkout with no declared identity', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.DATABASE_URL = PRIMARY_URL;

    expect(() => getDevelopmentDatabaseUrl()).toThrow(
      /CHURCH_WORKTREE is not set/,
    );
  });

  it.each([
    ['integration', 'church_develop_int'],
    ['e2e', 'church_develop_e2e'],
    ['another worktree', 'church_other_dev'],
    ['unmanaged', 'postgres'],
  ])('refuses the %s database', (_label, database) => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.CHURCH_WORKTREE = 'develop';
    process.env.DATABASE_URL = `postgresql://postgres:postgres@localhost:5444/${database}`;

    expect(() => getDevelopmentDatabaseUrl()).toThrow();
  });

  it.each([
    ['a remote host', 'db.example.com'],
    ['a private-network host', '10.0.0.12'],
  ])('refuses a production-like target on %s before reporting it', (_label, host) => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.CHURCH_WORKTREE = 'develop';
    process.env.DATABASE_URL = `postgresql://postgres:postgres@${host}:5432/church`;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    expect(() => getDevelopmentDatabaseUrl()).toThrow(/production-like/);
    expect(logSpy).not.toHaveBeenCalled();
  });

  it.each([
    'localhost',
    '127.0.0.1',
    '[::1]',
  ])('accepts the loopback host %s', (host) => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.CHURCH_WORKTREE = 'develop';
    process.env.DATABASE_URL = `postgresql://postgres:postgres@${host}:5444/church`;
    vi.spyOn(console, 'log').mockImplementation(() => {});

    expect(getDevelopmentDatabaseUrl()).toBe(process.env.DATABASE_URL);
  });

  it('refuses a production runtime even for its own development database', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';
    process.env.CHURCH_WORKTREE = 'develop';
    process.env.DATABASE_URL = PRIMARY_URL;
    vi.stubEnv('NODE_ENV', 'production');

    expect(() => getDevelopmentDatabaseUrl()).toThrow(/production-like/);
  });

  it('rejects a call made outside the development purpose', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'integration';
    process.env.DATABASE_URL = PRIMARY_URL;

    expect(() => getDevelopmentDatabaseUrl()).toThrow(
      /requires CHURCH_EXEC_PURPOSE=development/,
    );
  });

  it('rejects a missing DATABASE_URL', () => {
    process.env.CHURCH_EXEC_PURPOSE = 'development';

    expect(() => getDevelopmentDatabaseUrl()).toThrow(
      /DATABASE_URL was not resolved for the development purpose/,
    );
  });

  describe('in shared mode', () => {
    function useSharedMode(): void {
      process.env.CHURCH_EXEC_PURPOSE = 'development';
      process.env.CHURCH_WORKTREE = 'develop';
      stubSharedServices();
    }

    it('accepts the configured database host for the machine-prefixed primary database', () => {
      useSharedMode();
      process.env.DATABASE_URL = `${SHARED_DATABASE_SERVER}/church_laptop_develop_dev`;
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

      expect(getDevelopmentDatabaseUrl()).toBe(process.env.DATABASE_URL);
      expect(logSpy).toHaveBeenCalledWith(
        `purpose=development worktree=laptop_develop host=${SHARED_DATABASE_HOST} port=6543 database=church_laptop_develop_dev`,
      );
    });

    it('refuses the unprefixed church database', () => {
      useSharedMode();
      process.env.DATABASE_URL = `${SHARED_DATABASE_SERVER}/church`;

      expect(() => getDevelopmentDatabaseUrl()).toThrow(
        /does not match the expected "church_laptop_develop_dev"/,
      );
    });

    it('still refuses any other remote host', () => {
      useSharedMode();
      process.env.DATABASE_URL =
        'postgresql://church_worktrees:placeholder@db.example.com:6543/church_laptop_develop_dev';

      expect(() => getDevelopmentDatabaseUrl()).toThrow(/production-like/);
    });

    it('refuses shared mode without a machine slug, naming it', () => {
      useSharedMode();
      vi.stubEnv('CHURCH_MACHINE', '');
      process.env.DATABASE_URL = `${SHARED_DATABASE_SERVER}/church_laptop_develop_dev`;

      expect(() => getDevelopmentDatabaseUrl()).toThrow(/CHURCH_MACHINE/);
    });

    it('refuses shared mode with a missing storage value, naming it', () => {
      useSharedMode();
      vi.stubEnv('CHURCH_SHARED_S3_SECRET_ACCESS_KEY', '');
      process.env.DATABASE_URL = `${SHARED_DATABASE_SERVER}/church_laptop_develop_dev`;

      expect(() => getDevelopmentDatabaseUrl()).toThrow(
        /CHURCH_SHARED_S3_SECRET_ACCESS_KEY/,
      );
    });
  });
});
