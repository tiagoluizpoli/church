import { describe, expect, it } from 'bun:test';
import { checkAccessReads } from '../../validation/access-reads-guard';
import { readApplicationSourceFiles } from '../../validation/source-files';

const REPOSITORY =
  'apps/server/src/modules/core/infrastructure/repositories/drizzle-planted.repository.ts';
const PLACES = [
  REPOSITORY,
  'apps/server/src/modules/scheduling/application/db-planted-manager.ts',
  'apps/server/src/scripts/planted.ts',
  'apps/server/seeds/recipes/planted.ts',
  'packages/db/src/planted.ts',
];

const check = ({
  source,
  path = REPOSITORY,
}: {
  source: string;
  path?: string;
}) => checkAccessReads({ files: [{ path, source }], allowed: [] });

const inFunction = (body: string) =>
  `import { alias, eq, member, member as churchMember, ministryMembership } from '@church/db';
export function planted() {
  ${body}
}
`;

const READ_FIX = 'ask a shared condition (access-conditions.ts) instead';

describe('access reads guard', () => {
  it.each(PLACES)('refuses a read of either column in %s', (path) => {
    expect(
      check({
        path,
        source: inFunction("return eq(member.role, 'admin');"),
      }),
    ).toEqual([`${path}:3: planted reads member.role; ${READ_FIX}`]);
    expect(
      check({
        path,
        source: inFunction(
          'return { level: ministryMembership.ministryAccessLevel };',
        ),
      }),
    ).toEqual([
      `${path}:3: planted reads ministryMembership.ministryAccessLevel; ${READ_FIX}`,
    ]);
  });

  it.each([
    ['a renamed import', "return eq(churchMember.role, 'admin');"],
    ['an alias', "const other = alias(member, 'other'); return other.role;"],
    ['a second name', 'const other = member; return other.role;'],
    ['a bracket', "return member['role'];"],
    ['a destructured column', 'const { role } = member; return role;'],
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
    ['a written row read back', 'return db.update(member).set(x).returning();'],
    ['raw SQL', "return sql`select m.role from member m where m.id = '1'`;"],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: the planted source holds a template
    ['raw SQL on the table', 'return sql`select cm.role from ${member} cm`;'],
    ['raw SQL, quoted', `return sql\`select "role" from "member"\`;`],
  ])('refuses a Church access read through %s', (_, body) => {
    expect(check({ source: inFunction(body) })).toEqual([
      `${REPOSITORY}:3: planted reads member.role; ${READ_FIX}`,
    ]);
  });

  it('refuses a leader level read in raw SQL, and through a namespace import', () => {
    const line = `planted reads ministryMembership.ministryAccessLevel; ${READ_FIX}`;
    expect(
      check({
        source: inFunction(
          "return sql`select 1 from x where mm.ministry_access_level = 'leader'`;",
        ),
      }),
    ).toEqual([`${REPOSITORY}:3: ${line}`]);
    expect(
      check({
        source: `import * as schema from '@church/db';
class Planted {
  planted() {
    return schema.ministryMembership.ministryAccessLevel;
  }
}`,
      }),
    ).toEqual([`${REPOSITORY}:4: Planted.${line}`]);
  });

  it('leaves the writers alone, and the offers of an invitation', () => {
    expect(
      check({
        source: `import { invitation, member, ministryInvitation, ministryMembership } from '@church/db';
export async function write(db, level) {
  await db.insert(member).values({ role: level });
  await db.update(member).set({ role: level }).where(eq(member.id, '1'));
  await db.insert(ministryMembership).values({ ministryAccessLevel: level }).returning({ id: ministryMembership.id });
  await db.select({ role: invitation.role, level: ministryInvitation.ministryAccessLevel }).from(invitation);
  await db.select({ id: member.id }).from(member).for('update', { of: member });
}`,
      }),
    ).toEqual([]);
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

  it('allows a named function only, and refuses an allowance nobody uses', () => {
    const source = inFunction('return member.role;');
    const allowance = { path: REPOSITORY, reason: 'a reason' };
    expect(
      checkAccessReads({
        files: [{ path: REPOSITORY, source }],
        allowed: [{ ...allowance, in: 'planted' }],
      }),
    ).toEqual([]);
    expect(
      checkAccessReads({
        files: [{ path: REPOSITORY, source }],
        allowed: [{ ...allowance, in: 'another' }],
      }),
    ).toEqual([
      `${REPOSITORY}:3: planted reads member.role; ${READ_FIX}`,
      `${REPOSITORY}: another is allowed but reads neither column; remove the allowance`,
    ]);
  });

  it('checks the information-only condition is asked in its three places', () => {
    const path = 'apps/server/src/modules/core/application/planted-manager.ts';
    expect(
      check({
        path,
        source: `import { isMinistryLeaderForInformationOnly } from '../infrastructure/repositories/access-conditions';
export const decide = () => isMinistryLeaderForInformationOnly({ userId, churchId, ministryId });`,
      }),
    ).toEqual([
      `${path}:2: decide asks isMinistryLeaderForInformationOnly; only its three named places may, to tell people something`,
    ]);
  });

  it('passes on the repository', () => {
    expect(checkAccessReads({ files: readApplicationSourceFiles() })).toEqual(
      [],
    );
  });
});
