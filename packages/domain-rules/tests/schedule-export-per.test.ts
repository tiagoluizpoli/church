import { describe, expect, it } from 'vitest';
import {
  exportFiles,
  exportPartPlaces,
  exportPerAllowed,
  exportPerInOrder,
  exportPerLevels,
} from '@/schedule-export-per';

const step = (kind: string, name: string) => ({ kind, name, week: null });
const part = (...path: ReturnType<typeof step>[]) => ({
  ...(path.at(-1) ?? step('all', '')),
  path,
});
// Setor, then Grupo: Kids holds two groups, Maternal one.
const parts = [
  part(step('sector', 'Kids'), step('group', 'Domingos')),
  part(step('sector', 'Kids'), step('group', 'Quartas')),
  part(step('sector', 'Maternal'), step('group', 'Domingos')),
];
const names = (steps: { name: string | null }[]) => steps.map((s) => s.name);

describe('exportPerLevels', () => {
  it('takes one choice for every level, or one per level', () => {
    expect(exportPerLevels({ per: ['export'], levels: 2 })).toEqual([
      'export',
      'export',
    ]);
    expect(exportPerLevels({ per: ['part', 'together'], levels: 2 })).toEqual([
      'part',
      'together',
    ]);
    expect(exportPerLevels({ per: ['together'], levels: 0 })).toEqual([]);
    expect(
      exportPerLevels({ per: ['part', 'together'], levels: 1 }),
    ).toBeNull();
  });
});

describe('exportPerInOrder / exportPerAllowed', () => {
  it('never lets an inner level be more separate than its outer one', () => {
    expect(exportPerInOrder({ per: ['part', 'together'] })).toBe(true);
    expect(exportPerInOrder({ per: ['export', 'export'] })).toBe(true);
    expect(exportPerInOrder({ per: ['together', 'part'] })).toBe(false);
    expect(exportPerInOrder({ per: ['export', 'part'] })).toBe(false);
    expect(exportPerAllowed({ per: 'part' })).toBe(true);
    expect(exportPerAllowed({ outer: 'export', per: 'together' })).toBe(true);
    expect(exportPerAllowed({ outer: 'export', per: 'part' })).toBe(false);
  });
});

describe('exportFiles', () => {
  it('makes one file per value of the Por arquivo levels', () => {
    const bySector = exportFiles({ parts, per: ['part', 'together'] });
    expect(bySector.map((f) => names(f.path))).toEqual([
      ['Kids'],
      ['Maternal'],
    ]);
    expect(bySector.map((f) => f.parts.length)).toEqual([2, 1]);
    expect(exportFiles({ parts, per: ['part', 'part'] })).toHaveLength(3);
    expect(exportFiles({ parts, per: ['export', 'together'] })).toEqual([
      { parts, path: [] },
    ]);
  });
});

describe('exportPartPlaces', () => {
  it('starts a fresh image where a Por imagem cut changes and names the Juntas cuts over the part', () => {
    const places = exportPartPlaces({ parts, per: ['export', 'together'] });
    expect(places.map((p) => p.fresh)).toEqual([false, false, true]);
    expect(places.map((p) => names(p.header))).toEqual([
      ['Kids'],
      ['Kids'],
      ['Maternal'],
    ]);
    expect(places.map((p) => names(p.label))).toEqual([
      ['Domingos'],
      ['Quartas'],
      ['Domingos'],
    ]);
  });

  it('runs every part on when all levels are Juntas, and breaks at every part when none is', () => {
    expect(
      exportPartPlaces({ parts, per: ['together', 'together'] }).map(
        (p) => p.fresh,
      ),
    ).toEqual([false, false, false]);
    expect(
      exportPartPlaces({ parts, per: ['export', 'export'] }).map(
        (p) => p.fresh,
      ),
    ).toEqual([false, true, true]);
    expect(
      exportPartPlaces({ parts, per: ['together', 'together'] })[0]?.header,
    ).toEqual([]);
  });
});
