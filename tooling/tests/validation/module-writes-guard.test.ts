import { describe, expect, it } from 'bun:test';
import {
  checkModuleWrites,
  MINT_PLACE,
  MODULE_WRITE_PLACES,
} from '../../validation/module-writes-guard';
import { readApplicationSourceFiles } from '../../validation/source-files';

const MANAGER =
  'apps/server/src/modules/core/application/db-planted-manager.ts';
const REPOSITORY =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-church-module.repository.ts';
const PLACES = [
  MANAGER,
  'apps/server/src/modules/billing/infrastructure/repositories/drizzle-planted.repository.ts',
  'apps/server/src/scripts/planted.ts',
  'packages/db/src/planted.ts',
];

const check = ({ source, path = MANAGER }: { source: string; path?: string }) =>
  checkModuleWrites({ files: [{ path, source }] });

const inFunction = (body: string) =>
  `import { alias, church, churchModule, churchModule as modules } from '@church/db';
export function planted() {
  ${body}
}
`;

const MODULE_FIX =
  'only DrizzleChurchModuleRepository.saveOn, DrizzleChurchModuleRepository.write, DrizzleChurchModuleRepository.writeRetention may, with a clearance but for the retention marks (ADR-0029)';
const TIME_ZONE_FIX = 'it is set once, when the Church is created (ADR-0029)';
const MINT_FIX =
  'only DbChurchModuleManager.clearBeforeChange may, after Billing answered ready (ADR-0029)';

describe('module writes guard', () => {
  it.each(PLACES)('refuses a write of church_module in %s', (path) => {
    expect(
      check({
        path,
        source: inFunction(
          'return tx.update(churchModule).set({ isOn: false });',
        ),
      }),
    ).toEqual([`${path}:3: planted writes church_module; ${MODULE_FIX}`]);
  });

  it.each([
    ['an insert', 'return tx.insert(churchModule).values(row);'],
    ['a delete', 'return tx.delete(churchModule);'],
    ['a renamed import', 'return tx.delete(modules);'],
    [
      'an alias',
      "const other = alias(churchModule, 'other'); return tx.update(other).set(row);",
    ],
    [
      'a second name',
      'const other = churchModule; return tx.insert(other).values(row);',
    ],
  ])('refuses a write of church_module through %s', (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${MANAGER}:3: planted writes church_module; ${MODULE_FIX}`,
    ]);
  });

  it.each([
    [
      'an update',
      'return db.execute(sql`UPDATE church_module SET is_on = false`);',
    ],
    [
      'an insert',
      'return db.execute(\'insert into "church_module" values (1)\');',
    ],
    [
      'an interpolated table',
      'return db.execute(sql`delete from ${churchModule} where true`);',
    ],
  ])('refuses %s of church_module in SQL', (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${MANAGER}:3: planted writes church_module in SQL; only the Module repository may, with a clearance (ADR-0029)`,
    ]);
  });

  it('lets anyone read church_module', () => {
    expect(
      check({
        source: inFunction(
          'return db.select().from(churchModule).innerJoin(modules, on);',
        ),
      }),
    ).toEqual([]);
    expect(
      check({
        source: inFunction(
          'return db.execute(sql`select * from church_module`);',
        ),
      }),
    ).toEqual([]);
  });

  it('lets the repository write in its three writing methods only', () => {
    const source = (method: string) =>
      `import { churchModule } from '@church/db';
export class DrizzleChurchModuleRepository {
  async ${method}() { return tx.update(churchModule).set(row); }
  async saveOn() {}
  async write() {}
  async writeRetention() {}
}
`;
    expect(check({ path: REPOSITORY, source: source('saveOn') })).toEqual([]);
    expect(check({ path: REPOSITORY, source: source('write') })).toEqual([]);
    expect(
      check({ path: REPOSITORY, source: source('writeRetention') }),
    ).toEqual([]);
    expect(check({ path: REPOSITORY, source: source('saveOff') })).toEqual([
      `${REPOSITORY}:3: DrizzleChurchModuleRepository.saveOff writes church_module; ${MODULE_FIX}`,
    ]);
  });

  it.each([
    [
      'an update',
      "return tx.update(church).set({ timezone: 'America/Noronha' });",
    ],
    ['a quoted key', "return tx.update(church).set({ 'timezone': zone });"],
    [
      'an upsert',
      'return tx.insert(church).values(row).onConflictDoUpdate({ target: church.id, set: { timezone } });',
    ],
  ])("refuses a change of a Church's time zone through %s", (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${MANAGER}:3: planted changes a Church's time zone; ${TIME_ZONE_FIX}`,
    ]);
  });

  it("refuses a change of a Church's time zone in SQL", () => {
    expect(
      check({
        source: inFunction(
          "return db.execute(sql`UPDATE church SET timezone = 'UTC' WHERE id = ${id}`);",
        ),
      }),
    ).toEqual([
      `${MANAGER}:3: planted changes a Church's time zone in SQL; ${TIME_ZONE_FIX}`,
    ]);
  });

  it.each([
    ['a patch built in a variable', 'return tx.update(church).set(patch);'],
    ['a spread', 'return tx.update(church).set({ name, ...patch });'],
    ['a computed key', 'return tx.update(church).set({ [column]: value });'],
    [
      'an upsert patch in a variable',
      'return tx.insert(church).values(row).onConflictDoUpdate({ target: church.id, set: patch });',
    ],
    [
      'a shorthand upsert patch',
      'return tx.insert(church).values(row).onConflictDoUpdate({ target: church.id, set });',
    ],
    [
      'a spread upsert config',
      'return tx.insert(church).values(row).onConflictDoUpdate({ ...config });',
    ],
    [
      'an upsert config in a variable',
      'return tx.insert(church).values(row).onConflictDoUpdate(config);',
    ],
  ])('refuses %s on a Church, which it cannot read', (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${MANAGER}:3: planted patches a Church with a value this guard cannot read; name each column in an object literal there, so a change of its time zone shows (ADR-0029)`,
    ]);
  });

  it('refuses a renamed import of clearModulesChange', () => {
    expect(
      check({
        source: `import { clearModulesChange as mint } from '../domain/services/modules/modules-change-clearance';
export const sneak = () => mint({ churchId, tx });`,
      }),
    ).toEqual([
      `${MANAGER}:1: the module uses clearModulesChange; ${MINT_FIX}`,
    ]);
  });

  it('lets a Church be created with its time zone, and other columns change', () => {
    expect(
      check({
        source: inFunction(
          "return tx.insert(church).values({ id, timezone: 'UTC' });",
        ),
      }),
    ).toEqual([]);
    expect(
      check({
        source: inFunction("return tx.update(church).set({ name: 'New' });"),
      }),
    ).toEqual([]);
  });

  it('refuses a clearance minted outside the one place', () => {
    const source = (method: string) =>
      `import { clearModulesChange } from '../domain/services/modules/modules-change-clearance';
export class DbChurchModuleManager {
  ${method}() { return clearModulesChange({ churchId, tx }); }
  clearBeforeChange() {}
}
`;
    const path = MINT_PLACE.path;
    expect(check({ path, source: source('clearBeforeChange') })).toEqual([]);
    expect(check({ path, source: source('update') })).toEqual([
      `${path}:3: DbChurchModuleManager.update uses clearModulesChange; ${MINT_FIX}`,
    ]);
    expect(
      check({
        source: `import { clearModulesChange } from '@/modules/core/domain/services/modules/modules-change-clearance';
export const sneak = () => clearModulesChange({ churchId, tx });`,
      }),
    ).toEqual([`${MANAGER}:2: sneak uses clearModulesChange; ${MINT_FIX}`]);
  });

  it('names a place that is gone', () => {
    const [saveOn] = MODULE_WRITE_PLACES;
    expect(
      check({
        path: REPOSITORY,
        source: `export class DrizzleChurchModuleRepository {
  async write() {}
  async writeRetention() {}
}
`,
      }),
    ).toEqual([
      `${REPOSITORY}: ${saveOn?.in} is gone; update the guard's named places`,
    ]);
  });

  it('does not check seeds or tests', () => {
    const body = inFunction('return tx.update(churchModule).set(row);');
    expect(
      check({ path: 'apps/server/seeds/recipes/planted.ts', source: body }),
    ).toEqual([]);
    expect(
      check({ path: 'apps/server/tests/http/planted.test.ts', source: body }),
    ).toEqual([]);
  });

  it('passes on the repository', () => {
    expect(checkModuleWrites({ files: readApplicationSourceFiles() })).toEqual(
      [],
    );
  });
});
