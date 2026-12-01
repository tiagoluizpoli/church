import { describe, expect, it } from 'bun:test';
import {
  type DatabasePurpose,
  DatabaseTargetError,
  resolveDatabaseTarget,
} from '../../../packages/db/src/database-target-resolver';
import {
  machineScopedWorktree,
  type SharedServices,
} from '../../../packages/db/src/machine-scope';
import { worktreeDatabaseUrls } from '../../worktree/database-targets';
import { SHARED_SERVICES } from './shared-values-fixture';

const PURPOSES: DatabasePurpose[] = ['development', 'integration', 'e2e'];

interface DatabaseNamesInput {
  worktree: string;
  services?: SharedServices;
}

function databaseNames(input: DatabaseNamesInput): string[] {
  const urls = worktreeDatabaseUrls(input);
  return PURPOSES.map((purpose) => new URL(urls[purpose]).pathname.slice(1));
}

describe('worktreeDatabaseUrls', () => {
  it('keeps church for primary development and adds dedicated test databases', () => {
    expect(databaseNames({ worktree: 'develop' })).toEqual([
      'church',
      'church_develop_int',
      'church_develop_e2e',
    ]);
  });

  it('derives three readable databases from a feature worktree identity', () => {
    expect(databaseNames({ worktree: 'feature_a' })).toEqual([
      'church_feature_a_dev',
      'church_feature_a_int',
      'church_feature_a_e2e',
    ]);
  });

  it('points every purpose at the root Compose PostgreSQL', () => {
    const urls = worktreeDatabaseUrls({ worktree: 'feature_a' });

    for (const purpose of PURPOSES) {
      const url = new URL(urls[purpose]);
      expect(`${url.hostname}:${url.port}`).toBe('127.0.0.1:5444');
    }
  });

  for (const worktree of ['develop', 'feature_a', 'feature_b__1a2b3c4d']) {
    it(`gives "${worktree}" targets the resolver accepts for every purpose`, () => {
      const candidates = worktreeDatabaseUrls({ worktree });

      for (const purpose of PURPOSES) {
        expect(() =>
          resolveDatabaseTarget({ purpose, worktree, candidates }),
        ).not.toThrow();
      }
    });
  }
});

const SERVICES = SHARED_SERVICES;

describe('worktreeDatabaseUrls in shared mode', () => {
  it('points every purpose at the configured server with its user, password, host and port', () => {
    const urls = worktreeDatabaseUrls({
      worktree: 'feature_a',
      services: SERVICES,
    });

    expect(urls).toEqual({
      development:
        'postgresql://church_worktrees:db-placeholder@db.shared.invalid:6543/church_laptop_feature_a_dev',
      integration:
        'postgresql://church_worktrees:db-placeholder@db.shared.invalid:6543/church_laptop_feature_a_int',
      e2e: 'postgresql://church_worktrees:db-placeholder@db.shared.invalid:6543/church_laptop_feature_a_e2e',
    });
  });

  it('prefixes the primary checkout instead of claiming church', () => {
    expect(databaseNames({ worktree: 'develop', services: SERVICES })).toEqual([
      'church_laptop_develop_dev',
      'church_laptop_develop_int',
      'church_laptop_develop_e2e',
    ]);
  });

  it('falls back to a hashed identity when the prefixed one is too long', () => {
    const worktree = 'w'.repeat(46);
    const names = databaseNames({ worktree, services: SERVICES });

    for (const name of names) {
      expect(name).toMatch(/^church_laptop_w+__[0-9a-f]{8}_(dev|int|e2e)$/);
      expect(name.length).toBeLessThanOrEqual(63);
    }
    expect(
      databaseNames({ worktree: 'v'.repeat(46), services: SERVICES }),
    ).not.toEqual(names);
  });

  for (const worktree of ['develop', 'feature_a', 'w'.repeat(46)]) {
    it(`gives "${worktree}" shared targets the resolver accepts for every purpose`, () => {
      const candidates = worktreeDatabaseUrls({ worktree, services: SERVICES });
      const scoped = machineScopedWorktree({ worktree, services: SERVICES });

      for (const purpose of PURPOSES) {
        expect(() =>
          resolveDatabaseTarget({ purpose, worktree: scoped, candidates }),
        ).not.toThrow();
      }
    });
  }

  it('still refuses a shared target named for another purpose', () => {
    const urls = worktreeDatabaseUrls({
      worktree: 'feature_a',
      services: SERVICES,
    });
    const worktree = machineScopedWorktree({
      worktree: 'feature_a',
      services: SERVICES,
    });

    expect(() =>
      resolveDatabaseTarget({
        purpose: 'e2e',
        worktree,
        candidates: { ...urls, e2e: urls.integration },
      }),
    ).toThrow(DatabaseTargetError);
  });
});
