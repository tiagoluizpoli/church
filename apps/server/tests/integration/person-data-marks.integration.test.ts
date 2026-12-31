import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
  type Catalog,
  findUnanswered,
  findUnmarkedRetention,
  readCatalog,
} from './person-data-check';
import { PERSON_DATA_DECLARATIONS } from '@/main/di/person-data';
import { SWITCHABLE_MODULES } from '@/main/di/switchable-modules';
import type { PersonDataDeclaration } from '@/modules/core/domain/person-data/person-data-declaration';
import { testDb } from '@/tests/integration/repositories/setup';

const ROLLED_BACK = new Error('planted table rolled back');

interface WithPlantedTableInput {
  ddl: string;
}

/** The catalog with one made-up table in it, never committed. */
async function withPlantedTable({
  ddl,
}: WithPlantedTableInput): Promise<Catalog> {
  let catalog: Catalog | undefined;
  await testDb
    .transaction(async (tx) => {
      await tx.execute(sql.raw(ddl));
      catalog = await readCatalog({ db: tx });
      throw ROLLED_BACK;
    })
    .catch((error: unknown) => {
      if (error !== ROLLED_BACK) throw error;
    });
  if (!catalog) throw new Error('no catalog read');
  return catalog;
}

interface MadeUpInput {
  tables: PersonDataDeclaration['tables'];
}

function withMadeUp({ tables }: MadeUpInput): PersonDataDeclaration[] {
  return [...PERSON_DATA_DECLARATIONS, { module: 'made-up', tables }];
}

describe('test 1: nothing is left without an answer (spec #1545)', () => {
  it('marks every table, link to a Person, JSON and text column of the migrated database', async () => {
    const catalog = await readCatalog({ db: testDb });

    expect(
      findUnanswered({ catalog, declarations: PERSON_DATA_DECLARATIONS }),
    ).toEqual([]);
  });

  describe('fails on a planted problem', () => {
    it('a made-up table with an unmarked link to a Person', async () => {
      const catalog = await withPlantedTable({
        ddl: 'create table made_up (id uuid primary key, user_id text not null references "user"(id))',
      });

      expect(
        findUnanswered({ catalog, declarations: PERSON_DATA_DECLARATIONS }),
      ).toEqual([
        'made_up.user_id: links to user, no mark',
        'made_up: no Module marks it',
      ]);
    });

    it('an unmarked link through a Volunteer or a Ministry Membership', async () => {
      const catalog = await withPlantedTable({
        ddl: `create table made_up (
          id uuid primary key,
          volunteer_id uuid references volunteer(id),
          ministry_membership_id uuid references ministry_membership(id))`,
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [{ table: 'made_up', mark: 'stays' }],
          }),
        }),
      ).toEqual([
        'made_up.ministry_membership_id: links to ministry_membership, no mark',
        'made_up.volunteer_id: links to volunteer, no mark',
      ]);
    });

    it.each([
      'anonymise',
      'log',
    ] as const)('a column marked %s that still cascades', async (mark) => {
      const catalog = await withPlantedTable({
        ddl: 'create table made_up (id uuid primary key, user_id text references "user"(id) on delete cascade)',
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              { table: 'made_up', mark, columns: { [mark]: ['user_id'] } },
            ],
          }),
        }),
      ).toEqual([`made_up.user_id: marked ${mark}, cascades from user`]);
    });

    it.each([
      'anonymise',
      'log',
    ] as const)('a column marked %s that cannot be empty', async (mark) => {
      const catalog = await withPlantedTable({
        ddl: 'create table made_up (id uuid primary key, user_id text not null references "user"(id))',
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              { table: 'made_up', mark, columns: { [mark]: ['user_id'] } },
            ],
          }),
        }),
      ).toEqual([`made_up.user_id: marked ${mark}, cannot be empty`]);
    });

    it('a mark that names a column or a table that does not exist', async () => {
      const catalog = await readCatalog({ db: testDb });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              {
                table: 'church',
                mark: 'stays',
                columns: { stays: ['gone', 'website'], delete: ['website'] },
              },
            ],
          }),
        }),
      ).toEqual([
        'church.gone: marked, no such column',
        'church.website: marked twice',
        'church: marked by core and made-up',
      ]);
      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [{ table: 'made_up', mark: 'stays' }],
          }),
        }),
      ).toEqual(['made_up: marked by made-up, no such table']);
    });

    it('an unmarked JSON column, and an unmarked text column beside a link', async () => {
      const catalog = await withPlantedTable({
        ddl: `create table made_up (
          id uuid primary key,
          user_id text references "user"(id),
          note text,
          details jsonb)`,
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              {
                table: 'made_up',
                mark: 'anonymise',
                columns: { anonymise: ['user_id'] },
              },
            ],
          }),
        }),
      ).toEqual([
        'made_up.details: JSON, no mark',
        'made_up.note: text beside a link to a Person, no mark',
      ]);
    });

    it('a link to a Person marked stays', async () => {
      const catalog = await withPlantedTable({
        ddl: 'create table made_up (id uuid primary key, user_id text references "user"(id))',
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              {
                table: 'made_up',
                mark: 'stays',
                columns: { stays: ['user_id'] },
              },
            ],
          }),
        }),
      ).toEqual(['made_up.user_id: links to user, marked stays']);
    });

    it('another link to a Person marked stays, even one that refuses deletion', async () => {
      const catalog = await withPlantedTable({
        ddl: 'create table made_up (id uuid primary key, user_id text references "user"(id) on delete restrict)',
      });

      expect(
        findUnanswered({
          catalog,
          declarations: withMadeUp({
            tables: [
              {
                table: 'made_up',
                mark: 'stays',
                columns: { stays: ['user_id'] },
              },
            ],
          }),
        }),
      ).toEqual(['made_up.user_id: links to user, marked stays']);
    });

    it.each([
      'no action',
      'cascade',
    ])("the Operator Action's operator marked stays once its link is on delete %s", async (onDelete) => {
      const catalog = await withPlantedTable({
        ddl: `alter table operator_action drop constraint operator_action_operator_id_user_id_fk;
          alter table operator_action add constraint operator_action_operator_id_user_id_fk
            foreign key (operator_id) references "user"(id) on delete ${onDelete}`,
      });

      expect(
        findUnanswered({ catalog, declarations: PERSON_DATA_DECLARATIONS }),
      ).toEqual(['operator_action.operator_id: links to user, marked stays']);
    });
  });
});

describe('test 1: every table of a switchable Module has a retention mark (spec #1555)', () => {
  it('marks each one delete or keep', () => {
    expect(
      findUnmarkedRetention({
        declarations: PERSON_DATA_DECLARATIONS,
        switchableModules: SWITCHABLE_MODULES,
      }),
    ).toEqual([]);
  });

  it('fails on a planted table of a switchable Module without one', () => {
    const planted: PersonDataDeclaration = {
      module: SWITCHABLE_MODULES[0] ?? 'scheduling',
      tables: [{ table: 'planted_rota', mark: 'stays' }],
    };
    expect(
      findUnmarkedRetention({
        declarations: [...PERSON_DATA_DECLARATIONS, planted],
        switchableModules: SWITCHABLE_MODULES,
      }),
    ).toEqual(['planted_rota: scheduling gives it no retention mark']);
  });

  it('asks nothing of a Module that is always on', () => {
    expect(
      findUnmarkedRetention({
        declarations: [
          { module: 'core', tables: [{ table: 'church', mark: 'stays' }] },
        ],
        switchableModules: SWITCHABLE_MODULES,
      }),
    ).toEqual([]);
  });
});
