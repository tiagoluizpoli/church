import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { searchMatches } from '@/modules/core/infrastructure/repositories/helpers';
import { foldName } from '@/shared/domain/fold-name';
import { schedulingTestDb as db } from '@/tests/scheduling-reshape/setup';

/** name, typed, whether the search finds it. */
const CASES = [
  ['Sílvia', 'silvia', true],
  ['Silvia', 'Sílvia', true],
  // Stored decomposed, as some keyboards send it.
  ['Sílvia', 'SÍLVIA', true],
  ['Conceição', 'conceicao', true],
  ['CONCEIÇÃO', 'ceiçã', true],
  ['İris', 'iris', true],
  ['50% off', '50%', true],
  ['500', '50%', false],
  ['A_B', 'a_b', true],
  ['axb', 'a_b', false],
  ['back\\slash', 'k\\s', true],
  ['backslash', 'k\\s', false],
  // Accents outside U+0300 to U+036F stay: not every diacritic is one.
  ["d'Avila", 'd´avila', false],
  ['Sílvia', 'silvio', false],
] as const;

describe('search folding', () => {
  it.each(
    CASES,
  )('%s searched by %s: %s, in SQL and in memory', async (name, typed, found) => {
    const column = sql`${name}::text`;
    const { rows } = await db.execute(
      sql`select ${searchMatches({ column, search: typed })} as found`,
    );

    expect(rows[0]?.found).toBe(found);
    expect(foldName({ value: name }).includes(foldName({ value: typed }))).toBe(
      found,
    );
  });
});
