import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isSchedulingScreen } from '@/shared/utils/scheduling-screens';

const ROUTES = join(__dirname, '../../../src/routes/app/_active-church');

/**
 * Layouts that only lend Core pages Scheduling's parts (breadcrumbs, a tab).
 * Their pages stay writable under the Lock.
 */
const CORE_LAYOUTS = ['_planning-admin.tsx', 'ministries/$ministryId.tsx'];

/** A file that gates on Scheduling, or takes its screen from Scheduling. */
const showsScheduling = (source: string) =>
  source.includes('module="scheduling"') ||
  source.includes('@/features/scheduling');

const routeFiles = readdirSync(ROUTES, { recursive: true, encoding: 'utf8' })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file.endsWith('.tsx'))
  // A `-` file is no route.
  .filter((file) => !file.split('/').some((part) => part.startsWith('-')));

const routeIdOf = (file: string) =>
  `/app/_active-church/${file.replace(/\.tsx$/, '').replaceAll('.$', '/$')}`;

describe('Volunteer Scheduling screens', () => {
  const found = routeFiles.filter(
    (file) =>
      !CORE_LAYOUTS.includes(file) &&
      showsScheduling(readFileSync(join(ROUTES, file), 'utf8')),
  );

  it('finds them in the code', () => {
    expect(found).toContain('ministries/$ministryId/settings/scheduling.tsx');
    expect(found.length).toBeGreaterThan(8);
  });

  it('gives every one the read-only line', () => {
    const missed = found.filter(
      (file) => !isSchedulingScreen({ routeId: routeIdOf(file) }),
    );
    expect(missed).toEqual([]);
  });

  it('leaves Core pages out', () => {
    for (const file of ['index.tsx', 'notifications.tsx', 'modules.tsx']) {
      expect(isSchedulingScreen({ routeId: routeIdOf(file) })).toBe(false);
    }
  });
});
