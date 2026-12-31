import { describe, expect, it } from 'bun:test';
import {
  checkAccessReads,
  RELATIONS_TO_ACCESS_TABLES,
} from '../../validation/access-reads-guard';
import { readApplicationSourceFiles } from '../../validation/source-files';

const REPOSITORY =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-planted.repository.ts';
const PLACES = [
  REPOSITORY,
  'apps/server/src/modules/scheduling/application/db-planted-manager.ts',
  'apps/server/src/scripts/planted.ts',
  'apps/server/seeds/recipes/planted.ts',
  'packages/db/src/planted.ts',
  'packages/auth/src/planted.ts',
  'packages/domain-rules/src/planted.ts',
];

const check = ({
  source,
  path = REPOSITORY,
}: {
  source: string;
  path?: string;
}) => checkAccessReads({ files: [{ path, source }] });

const inFunction = (body: string) =>
  `import { alias, eq, member, member as churchMember } from '@church/db';
export function planted() {
  ${body}
}
`;

const INFORMATION = 'isMinistryLeaderForInformationOnly';
const READ_FIX = 'ask a shared condition (access-conditions.ts) instead';

describe('access reads guard', () => {
  it.each(PLACES)('refuses a read of the role column in %s', (path) => {
    expect(
      check({
        path,
        source: inFunction("return eq(member.betterAuthRole, 'member');"),
      }),
    ).toEqual([`${path}:3: planted reads member.betterAuthRole; ${READ_FIX}`]);
  });

  it.each([
    ['a renamed import', "return eq(churchMember.betterAuthRole, 'member');"],
    [
      'an alias',
      "const other = alias(member, 'other'); return other.betterAuthRole;",
    ],
    ['a second name', 'const other = member; return other.betterAuthRole;'],
    ['a bracket', "return member['betterAuthRole'];"],
    [
      'a destructured column',
      'const { betterAuthRole } = member; return betterAuthRole;',
    ],
    ['a whole row', 'return db.select().from(member);'],
    [
      'a whole row of a join',
      'return db.select().from(user).innerJoin(member, on);',
    ],
    ['a whole table in a select list', 'return db.select({ member }).from(x);'],
    [
      'a whole table under another name',
      'return db.select({ row: member }).from(x);',
    ],
    ['every column', 'return getTableColumns(member);'],
    ['a relational query', 'return db.query.member.findFirst({ where });'],
    [
      'a relation',
      'return db.query.organization.findMany({ with: { members: true } });',
    ],
    [
      'a relation of a relation',
      "return db.query.church.findFirst({ with: { organization: { with: { 'members': { limit: 1 } } } } });",
    ],
    ['a written row read back', 'return db.update(member).set(x).returning();'],
    ['raw SQL', "return sql`select m.role from member m where m.id = '1'`;"],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the planted source holds a template
    ['raw SQL on the table', 'return sql`select cm.role from ${member} cm`;'],
    ['raw SQL, quoted', `return sql\`select "role" from "member"\`;`],
  ])('refuses a Church access read through %s', (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${REPOSITORY}:3: planted reads member.betterAuthRole; ${READ_FIX}`,
    ]);
  });

  it.each([
    '@church/db/index',
    '@church/db/schema',
    '@church/db/schema/index',
    '@church/db/schema/core/organization',
    './schema',
    '../schema/core/organization',
    '../../../db/src/schema/core/organization.ts',
  ])('refuses a read through the tables of %s', (from) => {
    const source = `import { member } from '${from}';
import * as tables from '${from}';
export const planted = () => [member.betterAuthRole, tables.member.betterAuthRole];`;
    expect(check({ source })).toEqual([
      `${REPOSITORY}:3: planted reads member.betterAuthRole; ${READ_FIX}`,
    ]);
  });

  it('knows every relation of the schema that returns the table', () => {
    const declared = readApplicationSourceFiles()
      .filter(({ path }) => path.startsWith('packages/db/src/schema/'))
      .flatMap(({ source }) => [
        ...source.matchAll(/(\w+):\s*(?:one|many)\(\s*(member)\b/g),
      ])
      .map(([, relation, table]) => [relation, table]);
    expect(Object.fromEntries(declared)).toEqual(RELATIONS_TO_ACCESS_TABLES);
  });

  it('leaves the writers alone, and the offers of an invitation', () => {
    expect(
      check({
        source: `import { invitation, member, ministryInvitation } from '@church/db';
export async function write(db) {
  await db.insert(member).values({ betterAuthRole: 'member' });
  await db.update(member).set({ betterAuthRole: 'member' }).where(eq(member.id, '1'));
  await db.insert(member).values({ betterAuthRole: 'member' }).returning({ id: member.id });
  await db.select({ role: invitation.offeredAccessRole, level: ministryInvitation.ministryAccessLevel }).from(invitation);
  await db.select({ id: member.id }).from(member).for('update', { of: member });
}`,
      }),
    ).toEqual([]);
  });

  it.each([
    ['an import', "import { accessGrant } from '@church/db';"],
    [
      'a renamed import',
      "import { accessGrant as g } from '@church/db/schema';",
    ],
    [
      'a deep import',
      "import { accessGrant } from '../schema/permissions/access-grants';",
    ],
    ['another export', "export { accessGrant } from '@church/db';"],
    ['a namespace', 'const t = schema.accessGrant;'],
    ['a bracket', "const t = schema['accessGrant'];"],
    ['a relational query', 'db.query.accessGrant.findFirst();'],
    ['raw SQL', "db.execute('select role from access_grant');"],
    [
      'raw SQL in a template',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the planted source holds a template
      'sql`delete from "access_grant" where id = ${id}`;',
    ],
  ])('refuses the grant table outside its two files, through %s', (_, source) => {
    for (const path of PLACES) {
      expect(check({ path, source })).toEqual([
        expect.stringMatching(
          /:1: .+ uses access_grant; only the shared conditions and the grant repository/,
        ),
      ]);
    }
  });

  it.each([
    'apps/server/src/modules/core/infrastructure/repositories/access-conditions.ts',
    'packages/db/src/access-grants.ts',
  ])('lets %s use the grant table', (path) => {
    const source = "import { accessGrant } from '@church/db';";
    expect(check({ path, source })).toEqual([]);
  });

  it('lets the Account deletion marks name the grant table, and nothing more', () => {
    const path =
      'apps/server/src/modules/core/domain/person-data/supporting-modules-person-data.ts';
    expect(
      check({ path, source: "const marks = [{ table: 'access_grant' }];" }),
    ).toEqual([]);
    expect(
      check({ path, source: "db.execute('select role from access_grant');" }),
    ).toEqual([
      expect.stringMatching(
        /:1: .+ uses access_grant; only the shared conditions/,
      ),
    ]);
    expect(
      check({ path, source: "import { accessGrant } from '@church/db';" }),
    ).toEqual([
      expect.stringMatching(
        /:1: .+ uses access_grant; only the shared conditions/,
      ),
    ]);
  });

  it('refuses a condition inside a locking select', () => {
    const source = (
      select: string,
    ) => `import { leadsMinistry } from './access-conditions';
const rowLeads = leadsMinistry({ userId, churchId, ministryId });
class Planted {
  lock() {
    return db.select({ ${select} }).from(volunteer).for('update');
  }
}`;
    const refused = [
      `${REPOSITORY}:5: Planted.lock asks a condition inside a locking select; lock first, then ask in a new statement`,
    ];
    expect(
      check({
        source: source(
          'leads: leadsMinistry({ userId, churchId, ministryId })',
        ),
      }),
    ).toEqual(refused);
    expect(check({ source: source('leads: rowLeads') })).toEqual(refused);
    expect(check({ source: source('id: volunteer.id') })).toEqual([]);
  });

  it.each([
    'isChurchAdmin',
    'isChurchOwner',
    'churchRolesHeld',
    'churchGrantsHeld',
    'leadsMinistry',
    'leaderSince',
  ])('refuses %s inside a locking select', (condition) => {
    const source = `import { ${condition} } from './access-conditions';
export const planted = () => db.select({ held: ${condition}({ userId, churchId }) }).from(volunteer).for('update');`;
    expect(check({ source })).toEqual([
      `${REPOSITORY}:2: planted asks a condition inside a locking select; lock first, then ask in a new statement`,
    ]);
  });

  it.each([
    [
      'another name',
      "import { isChurchAdmin as a } from './access-conditions';",
      'a({ userId, churchId })',
    ],
    [
      'a namespace',
      "import * as access from './access-conditions';",
      'access.isChurchAdmin({ userId, churchId })',
    ],
    [
      'a second name',
      "import { isChurchAdmin } from './access-conditions';\nconst a = isChurchAdmin;",
      'a({ userId, churchId })',
    ],
  ])('refuses a condition under %s inside a locking select', (_, head, asked) => {
    const source = `${head}
export const planted = () => db.select({ admin: ${asked} }).from(volunteer).for('update');`;
    const line = source.split('\n').length;
    expect(check({ source })).toEqual([
      `${REPOSITORY}:${line}: planted asks a condition inside a locking select; lock first, then ask in a new statement`,
    ]);
  });

  it('refuses a locking select split over two statements', () => {
    const source = ({ select, locked }: { select: string; locked: string }) =>
      `import { isChurchAdmin } from './access-conditions';
function planted() {
  const query = db.select({ ${select} }).from(volunteer);
  return ${locked};
}
function other() {
  const query = db.select({ admin: isChurchAdmin({ userId, churchId }) }).from(volunteer);
  return query;
}`;
    const admin = 'isChurchAdmin({ userId, churchId })';
    const refused = [
      `${REPOSITORY}:4: planted asks a condition inside a locking select; lock first, then ask in a new statement`,
    ];
    expect(
      check({
        source: source({
          select: `admin: ${admin}`,
          locked: "tx ? query.for('update') : query",
        }),
      }),
    ).toEqual(refused);
    expect(
      check({
        source: source({
          select: 'id: volunteer.id',
          locked: `query.where(${admin}).for('update')`,
        }),
      }),
    ).toEqual(refused);
    expect(
      check({
        source: source({
          select: 'id: volunteer.id',
          locked: "query.for('update')",
        }),
      }),
    ).toEqual([]);
  });

  it('names a function that may ask the information-only condition and no longer does', () => {
    const path =
      'apps/server/src/modules/core/infrastructure/repositories/drizzle-ministry-membership.repository.ts';
    const source = (
      method: string,
    ) => `import { ${INFORMATION} } from './access-conditions';
class DrizzleMinistryMembershipRepository {
  ${method}() {
    return ${INFORMATION}({ userId, churchId, ministryId });
  }
}`;
    expect(check({ path, source: source('findStanding') })).toEqual([]);
    expect(check({ path, source: source('lockTarget') })).toEqual([
      `${path}:4: DrizzleMinistryMembershipRepository.lockTarget asks ${INFORMATION}; only the five functions the guard names may, to tell people something`,
      `${path}: DrizzleMinistryMembershipRepository.findStanding no longer asks ${INFORMATION}; remove it from the named places`,
    ]);
  });

  it.each([
    ['its name', '{ isMinistryLeaderForInformationOnly }', INFORMATION],
    ['another name', '{ isMinistryLeaderForInformationOnly as a }', 'a'],
    ['a namespace', '* as access', `access.${INFORMATION}`],
  ])('refuses the information-only condition outside its five functions, under %s', (_, imported, called) => {
    const path = 'apps/server/src/modules/core/application/planted-manager.ts';
    expect(
      check({
        path,
        source: `import ${imported} from '../infrastructure/repositories/access-conditions';
export const decide = () => ${called}({ userId, churchId, ministryId });`,
      }),
    ).toEqual([
      `${path}:2: decide asks isMinistryLeaderForInformationOnly; only the five functions the guard names may, to tell people something`,
    ]);
  });

  it('passes on the repository', () => {
    expect(checkAccessReads({ files: readApplicationSourceFiles() })).toEqual(
      [],
    );
  });
});
