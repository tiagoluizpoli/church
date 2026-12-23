import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const MIGRATION = join(
  import.meta.dirname,
  '../../src/migrations/0134_operator-action-and-courtesy-period.sql',
);

describe('0134_operator-action-and-courtesy-period', () => {
  // The previous application ignores Courtesy periods and months settled
  // without a Bill, so after a rollback it would bill them.
  it('declares itself rollback-incompatible, so deploy:rollback refuses to cross it', () => {
    const [firstLine] = readFileSync(MIGRATION, 'utf8').split('\n');

    expect(firstLine).toMatch(/^-- rollback-incompatible: \S/);
  });
});
