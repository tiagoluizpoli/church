import { describe, expect, it } from 'bun:test';
import {
  checkClientSorts,
  findClientSorts,
  getListOrderFailures,
  type SortBaselineMode,
} from '../../validation/list-order-guard';
import { SORT_BASELINE_PATH } from '../../validation/specifier-renames';

const PATH =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-example.repository.ts';

const failuresFor = (source: string, path = PATH) =>
  getListOrderFailures({ files: [{ path, source }] });

const missingOrder = (line: number) =>
  `${PATH}:${line}: list query has no .orderBy(): end it in a total ORDER BY, or add // list-order: <reason> above it`;

const partialOrder = (line: number) =>
  `${PATH}:${line}: list query's ORDER BY does not end in an id: end it with the id (…, asc(table.id)), or add // list-order: <reason> above it`;

describe('list order guard', () => {
  it('flags a list query without .orderBy()', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    return this.db
      .select()
      .from(roles)
      .where(eq(roles.churchId, churchId));
  }
}
`),
    ).toEqual([missingOrder(3)]);
  });

  it('accepts a list query that ends in .orderBy() and a .limit(1) read', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    return this.db.select().from(roles).orderBy(asc(roles.name), asc(roles.id));
  }
  async first() {
    const [row] = await this.db.select().from(roles).where(eq(roles.id, id)).limit(1);
    return row;
  }
}
`),
    ).toEqual([]);
  });

  it('flags a list query whose ORDER BY does not end in an id', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    return this.db
      .select()
      .from(roles)
      .orderBy(asc(roles.name));
  }
  async listByCode() {
    return this.db.select().from(roles).orderBy(asc(roles.id), roles.code);
  }
}
`),
    ).toEqual([partialOrder(3), partialOrder(9)]);
  });

  it('flags an ordered single-row read whose ORDER BY does not end in an id', () => {
    expect(
      failuresFor(`export class Example {
  async latest() {
    const [row] = await this.db.select().from(cycle).orderBy(desc(cycle.startDate)).limit(1);
    const [byId] = await this.db.select().from(cycle).orderBy(desc(cycle.startDate), desc(cycle.id)).limit(1);
    return { row, byId };
  }
}
`),
    ).toEqual([partialOrder(3)]);
  });

  it('accepts an ORDER BY ending in an id column, bare, descending or through sql', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    const name = sql\`\${user.name} COLLATE "C"\`;
    const id = sql\`\${member.id} COLLATE "C"\`;
    const a = await this.db.select().from(roles).orderBy(asc(roles.name), roles.id);
    const b = await this.db.select().from(roles).orderBy(desc(roles.name), desc(roles.id));
    const c = await this.db.select().from(member).orderBy(name, id);
    const d = await union(
      this.db.select({ id: block.id }).from(block),
      this.db.select({ id: event.id }).from(event),
    ).orderBy(asc(sql\`id\`));
    return { a, b, c, d };
  }
}
`),
    ).toEqual([]);
  });

  it('accepts a // list-order: <reason> opt-out on an ORDER BY that does not end in an id', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    // list-order: (ministry_id, position) is the primary key
    return this.db
      .select()
      .from(roles)
      .orderBy(asc(roles.ministryId), asc(roles.position));
  }
}
`),
    ).toEqual([]);
  });

  it('skips subqueries: call arguments, .as() and builders only passed to calls', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    const led = this.db.select({ id: ministry.id }).from(ministry);
    const counts = this.db
      .select({ id: role.ministryId, total: count() })
      .from(role)
      .groupBy(role.ministryId)
      .as('counts');
    await this.db.insert(audit).select(this.db.select().from(staged));
    return this.db
      .select({ leads: sql\`\${exists(led)}\` })
      .from(ministry)
      .leftJoin(counts, eq(counts.id, ministry.id))
      .where(inArray(ministry.id, this.db.select({ id: role.ministryId }).from(role)))
      .orderBy(asc(ministry.id));
  }
}
`),
    ).toEqual([]);
  });

  it('accepts an aggregate-only select without GROUP BY, and flags it grouped', () => {
    expect(
      failuresFor(`export class Example {
  async count() {
    const [row] = await this.db
      .select({ total: count(), latest: max(cycle.endDate), ministries: sql<number>\`count(distinct \${role.ministryId})::int\` })
      .from(cycle);
    return this.db
      .select({ state: cycle.state, total: count() })
      .from(cycle)
      .groupBy(cycle.state);
  }
}
`),
    ).toEqual([missingOrder(6)]);
  });

  it('accepts a // list-order: <reason> opt-out above the statement or the chain', () => {
    expect(
      failuresFor(`export class Example {
  async find() {
    // list-order: lookup by primary key
    const [row] = await this.db
      .select()
      .from(roles)
      .where(eq(roles.id, id));
    const [names, ids] = await Promise.all([
      // list-order: read into a Map keyed by id
      this.db.select().from(roles),
      this.db.select().from(sectors),
    ]);
    return { row, names, ids };
  }
}
`),
    ).toEqual([missingOrder(11)]);
  });

  it('flags the other selects of a statement whose one opt-out sits above it', () => {
    expect(
      failuresFor(`export class Example {
  async find() {
    // list-order: read into Maps keyed by id
    const [names, ids] = await Promise.all([
      this.db.select().from(roles),
      this.db.select().from(sectors),
    ]);
    // list-order: one role by primary key
    const [row] = byId
      ? await this.db.select().from(roles).where(eq(roles.id, id))
      : await this.db.select().from(roles).where(eq(roles.code, code));
    // list-order: one role by primary key
    const [first] = await this.db.select().from(roles).where(eq(roles.id, id)),
      rest = await this.db.select().from(sectors);
    return { names, ids, row, first, rest };
  }
}
`),
    ).toEqual([
      missingOrder(5),
      missingOrder(6),
      missingOrder(10),
      missingOrder(11),
      missingOrder(13),
      missingOrder(14),
    ]);
  });

  it('accepts an opt-out directly on its own chain, through await, parentheses or a return', () => {
    expect(
      failuresFor(`export class Example {
  async find() {
    const [names, ids] = await Promise.all([
      // list-order: read into a Map keyed by id
      this.db.select().from(roles),
      // list-order: read into a Map keyed by id
      this.db.select().from(sectors),
    ]);
    const roleIds =
      // list-order: a set of role ids; order unused
      (await this.db.select({ id: roles.id }).from(roles)).map(({ id }) => id);
    const [row] = byId
      ? // list-order: one role by primary key
        await this.db.select().from(roles).where(eq(roles.id, id))
      : // list-order: one role by its unique code
        await this.db.select().from(roles).where(eq(roles.code, code));
    // list-order: one role by primary key
    const [first] = await this.db.select().from(roles).where(eq(roles.id, id));
    // list-order: read into a Set of ids
    return this.db.select().from(sectors);
  }
}
`),
    ).toEqual([]);
  });

  it('accepts an opt-out the formatter moved after a ternary or into parentheses', () => {
    expect(
      failuresFor(`export class Example {
  async find() {
    const [row] = isValid
      ? // list-order: lookup by primary key
        await this.db.select().from(roles).where(eq(roles.id, id))
      : [];
    const first = (
      // list-order: one row per source message (unique)
      await this.db.select().from(roles).where(eq(roles.code, code))
    )[0];
    return { row, first };
  }
}
`),
    ).toEqual([]);
  });

  it('rejects an opt-out without a reason', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    // list-order:
    return this.db.select().from(roles);
  }
}
`),
    ).toEqual([
      `${PATH}:3: list-order opt-out needs a reason: // list-order: <why the order does not matter>`,
    ]);
  });

  it('checks a set operation as one list query', () => {
    expect(
      failuresFor(`export class Example {
  async uses() {
    const a = this.db.selectDistinct({ id: block.addressId }).from(block);
    const b = this.db.selectDistinct({ id: event.addressId }).from(event);
    const unordered = await union(a, b);
    const ordered = await union(a, b).orderBy(asc(sql\`id\`));
    return { unordered, ordered };
  }
}
`),
    ).toEqual([missingOrder(5)]);
  });

  it('ignores a .select() that is not a query builder', () => {
    expect(
      failuresFor(
        'export const plural = (count: number) => new Intl.PluralRules("pt-BR").select(count);\n',
      ),
    ).toEqual([]);
  });

  it('checks only server infrastructure files', () => {
    const source = 'export const list = () => db.select().from(roles);\n';
    expect(
      [
        'apps/server/src/modules/core/application/role/list-roles.ts',
        'apps/server/tests/modules/core/infrastructure/repositories/drizzle-role.repository.test.ts',
        'apps/server/seeds/recipes/roles.ts',
        'apps/web/src/infrastructure/roles.ts',
      ].flatMap((path) => failuresFor(source, path)),
    ).toEqual([]);
  });

  it('flags a builder stored in a variable and awaited later', () => {
    expect(
      failuresFor(`export class Example {
  async list() {
    const query = this.db.select().from(roles);
    return await query;
  }
}
`),
    ).toEqual([missingOrder(3)]);
  });
});

const WEB_PATH = 'apps/web/src/features/roles/role-list.tsx';
const SERVER_PATH =
  'apps/server/src/modules/core/application/role/list-roles.ts';

const sortsIn = (path: string, source: string) =>
  findClientSorts({ files: [{ path, source }] });

describe('client-side sort guard', () => {
  it('finds .sort() and .toSorted() in web source and server application code', () => {
    const source = `export const a = (xs: string[]) => [...xs].sort();
export const b = (xs: string[]) =>
  xs.toSorted((x, y) => x.localeCompare(y)).map((x) => x);
`;
    expect([
      ...sortsIn(WEB_PATH, source),
      ...sortsIn(SERVER_PATH, source),
    ]).toEqual([
      { path: WEB_PATH, line: 1 },
      { path: WEB_PATH, line: 3 },
      { path: SERVER_PATH, line: 1 },
      { path: SERVER_PATH, line: 3 },
    ]);
  });

  it('ignores files outside web source and server application code', () => {
    const source = 'export const a = (xs: string[]) => xs.toSorted();\n';
    expect(
      [
        'apps/server/src/modules/core/infrastructure/repositories/drizzle-role.repository.ts',
        'apps/server/src/modules/core/domain/role.ts',
        'apps/web/tests/features/roles/role-list.test.tsx',
        'libs/time/src/index.ts',
      ].flatMap((path) => sortsIn(path, source)),
    ).toEqual([]);
  });

  it('skips a sort with a // list-order: <reason> opt-out on its statement or chain', () => {
    expect(
      sortsIn(
        WEB_PATH,
        `export const names = (xs: string[]) => {
  // list-order: a local picker order the API does not define
  const sorted = [...xs].sort().map((x) => x.trim());
  return [
    // list-order: display-only, ids in a Set
    xs.toSorted(),
    xs.toSorted(),
  ];
};
`,
      ),
    ).toEqual([{ path: WEB_PATH, line: 7 }]);
  });
});

const LISTED = 'apps/web/src/features/roles/role-list.tsx';
const OTHER = 'apps/server/src/modules/core/application/role/list-roles.ts';
const sortsAt = (path: string, lines: number[]) =>
  lines.map((line) => ({ path, line }));

const check = ({
  sorts = sortsAt(LISTED, [4, 9]),
  mode = 'shrink-only' as SortBaselineMode,
  files = { [LISTED]: 2 } as Record<string, number>,
  baseFiles = { [LISTED]: 2 } as Record<string, number> | null,
  touched = [] as string[],
}) =>
  checkClientSorts({
    sorts,
    baseline: { mode, files },
    baseBaseline: baseFiles && { mode: 'shrink-only', files: baseFiles },
    touched: new Set(touched),
  });

describe('client-side sort baseline', () => {
  it('passes the baselined sites of an untouched file', () => {
    expect(check({})).toEqual([]);
  });

  it('fails a new sort in a file the baseline does not list', () => {
    expect(
      check({ sorts: [...sortsAt(LISTED, [4, 9]), ...sortsAt(OTHER, [7])] }),
    ).toEqual([
      `${OTHER}:7: client-side sort; order it in the server's query, or add // list-order: <reason> above it`,
    ]);
  });

  it('fails a listed file whose sorts grew past its count', () => {
    expect(check({ sorts: sortsAt(LISTED, [4, 9, 12]) })).toEqual([
      `${LISTED}: 3 client-side sorts, above its baseline of 2 (lines 4, 9, 12); order them in the server's query`,
    ]);
  });

  it('passes a touched listed file in shrink-only mode', () => {
    expect(check({ touched: [LISTED] })).toEqual([]);
  });

  it('fails a touched listed file in clean-on-touch mode', () => {
    expect(check({ mode: 'clean-on-touch', touched: [LISTED] })).toEqual([
      `${LISTED}: 2 client-side sorts in a baselined file this branch touches (lines 4, 9); order them in the server's query and drop it from ${SORT_BASELINE_PATH}`,
    ]);
  });

  it('fails a stale entry: a file with fewer sorts than listed, or none', () => {
    expect(
      check({
        sorts: sortsAt(LISTED, [4]),
        files: { [LISTED]: 2, [OTHER]: 1 },
        baseFiles: { [LISTED]: 2, [OTHER]: 1 },
      }),
    ).toEqual([
      `${SORT_BASELINE_PATH}: ${LISTED} has 1 client-side sort, not 2; lower its count`,
      `${SORT_BASELINE_PATH}: ${OTHER} has no client-side sorts; remove its entry`,
    ]);
  });

  it('fails a baseline that grew since the merge base', () => {
    expect(
      check({
        sorts: [...sortsAt(LISTED, [4, 9]), ...sortsAt(OTHER, [7])],
        files: { [LISTED]: 2, [OTHER]: 1 },
      }),
    ).toEqual([
      `${SORT_BASELINE_PATH}: ${OTHER} was added or raised; the baseline only shrinks`,
    ]);
  });

  it('rejects an unknown mode', () => {
    expect(check({ mode: 'loose' as SortBaselineMode })).toEqual([
      `${SORT_BASELINE_PATH}: mode must be "shrink-only" or "clean-on-touch", not "loose"`,
    ]);
  });
});
