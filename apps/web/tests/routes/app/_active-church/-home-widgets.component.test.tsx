import { describe, expect, it } from 'vitest';
import { homeWidgets } from '@/routes/app/_active-church/-home-widgets';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';

function widgets(capacities: Partial<HomeCapacities>) {
  const caps: HomeCapacities = {
    church: false,
    cycles: false,
    leadership: false,
    serving: false,
    churchWide: false,
    leadershipScope: '',
    ...capacities,
  };
  return homeWidgets
    .filter((widget) => widget.capacity(caps))
    .map((widget) => widget.id);
}

describe('Home widget registry', () => {
  it('selects widgets by additive capacity, attention before statistics', () => {
    expect(widgets({})).toEqual(['ownership-transfer', 'notifications']);
    // A serving caller reads notifications in the serving block's "O que mudou".
    expect(widgets({ serving: true })).toEqual([
      'ownership-transfer',
      'serving-actions',
    ]);
    expect(widgets({ leadership: true })).toEqual([
      'ownership-transfer',
      'notifications',
      'leadership',
      'cycle-band',
      'coverage',
      'trend',
    ]);
    expect(widgets({ church: true, leadership: true })).toEqual([
      'ownership-transfer',
      'notifications',
      'leadership',
      'cycle-band',
      'coverage',
      'trend',
      'church-priority',
      'admin-summary',
      'setup',
    ]);
    expect(widgets({ church: true, leadership: true, serving: true })).toEqual([
      'ownership-transfer',
      'serving-actions',
      'leadership',
      'cycle-band',
      'coverage',
      'trend',
      'church-priority',
      'admin-summary',
      'setup',
    ]);
  });
});
