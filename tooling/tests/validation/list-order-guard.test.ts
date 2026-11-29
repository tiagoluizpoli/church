import { describe, expect, it } from 'bun:test';
import { getListOrderFailures } from '../../validation/list-order-guard';

const PATH =
  'apps/server/src/infrastructure/repositories/drizzle-example.repository.ts';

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
        'apps/server/src/application/role/list-roles.ts',
        'apps/server/tests/infrastructure/repositories/drizzle-role.repository.test.ts',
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
