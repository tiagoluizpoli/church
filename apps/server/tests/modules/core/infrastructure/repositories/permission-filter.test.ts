import {
  ministry,
  ministryInvitation,
  ministryMembership,
  ministryParticipation,
  volunteer,
} from '@church/db';
import { count, eq, exists, sql } from 'drizzle-orm';
import { alias, QueryBuilder } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { permissionCatalog } from '@/main/di/permission-catalog';
import type { ChurchHeldRole } from '@/main/di/permission-catalog.types';
import { ChurchId } from '@/modules/core/domain/branded-ids/church-id';
import { MinistryId } from '@/modules/core/domain/branded-ids/ministry-id';
import { UserId } from '@/modules/core/domain/branded-ids/user-id';
import type { CorePermissionQuestion } from '@/modules/core/domain/permissions/core-access';
import type { AskedAccess } from '@/modules/core/domain/permissions/permission-question';
import { permissionFilter } from '@/modules/core/infrastructure/repositories/permission-filter';
import type { SchedulingPermissionQuestion } from '@/modules/scheduling/domain/permissions/scheduling-access';

const churchId = ChurchId.from('11111111-1111-4111-8111-111111111111');
const kids = MinistryId.from('33333333-3333-4333-8333-333333333331');
const music = MinistryId.from('33333333-3333-4333-8333-333333333332');
const userId = UserId.from('ana');

type CoreAccess = AskedAccess<CorePermissionQuestion>;

const accessOf = (...heldRoles: ChurchHeldRole[]): CoreAccess =>
  permissionCatalog.accessFor({ heldRoles });
const leads = (ministryId: MinistryId): ChurchHeldRole => ({
  role: 'ministry-leader',
  facts: { churchId, ministryId, userId },
});

const admin = accessOf({ role: 'admin', facts: { churchId } });
const kidsLeader = accessOf(leads(kids));
const nobody = accessOf();

/** An access whose conditions no catalog would hand out. */
const accessWhere = (...conditions: unknown[]): CoreAccess => ({
  can: () => false,
  requireAnywhere: () => undefined,
  conditionsFor: () => conditions as ReturnType<CoreAccess['conditionsFor']>,
});

const permission = 'core:ministries.view';
const queryBuilder = new QueryBuilder();
const ministryColumns = { churchId: 'churchId', ministryId: 'id' } as const;
const ownColumns = { churchId: 'churchId', ministryId: 'ministryId' } as const;

const ministriesSeenBy = (access: CoreAccess) =>
  permissionFilter({
    access,
    permission,
    table: ministry,
    columns: ministryColumns,
  });

const whereOf = (access: CoreAccess) => {
  const { sql: text, params } = queryBuilder
    .select({ id: ministry.id })
    .from(ministry)
    .where(ministriesSeenBy(access))
    .toSQL();
  return { where: text.split(' where ')[1], params };
};

describe('permissionFilter', () => {
  it('keeps the whole Church for an Admin', () => {
    expect(whereOf(admin)).toEqual({
      where: '(("ministry"."church_id" = $1))',
      params: [churchId],
    });
  });

  it('keeps the led Ministry for a leader, and any of several', () => {
    expect(whereOf(kidsLeader)).toEqual({
      where: '(("ministry"."church_id" = $1 and "ministry"."id" = $2))',
      params: [churchId, kids],
    });
    expect(whereOf(accessOf(leads(kids), leads(music)))).toEqual({
      where:
        '(("ministry"."church_id" = $1 and "ministry"."id" = $2) or ("ministry"."church_id" = $3 and "ministry"."id" = $4))',
      params: [churchId, kids, churchId, music],
    });
  });

  it('is false for somebody who holds nothing', () => {
    expect(whereOf(nobody)).toEqual({ where: 'false', params: [] });
  });
});

// In a select from ONE table drizzle drops the table names of columns that sit
// directly in a select-list fragment, and `church_id = church_id` is everybody.
describe('the SQL keeps its table names', () => {
  const KIDS_MEMBERSHIPS =
    '(("ministry_membership"."church_id" = $1 and "ministry_membership"."ministry_id" = $2))';
  const memberships = permissionFilter({
    access: kidsLeader,
    permission: 'core:people.view',
    table: ministryMembership,
    columns: ownColumns,
  });

  it('in the select list of a one-table select, and in its count', () => {
    const { sql: text } = queryBuilder
      .select({
        visible: ministriesSeenBy(kidsLeader),
        total: sql`count(*) filter (where ${ministriesSeenBy(kidsLeader)})`,
      })
      .from(ministry)
      .toSQL();

    expect(text).toBe(
      'select (("ministry"."church_id" = $1 and "ministry"."id" = $2)), count(*) filter (where (("ministry"."church_id" = $3 and "ministry"."id" = $4))) from "ministry"',
    );
  });

  it('in an `exists` in the select list of a one-table select', () => {
    const { sql: text } = queryBuilder
      .select({
        visible: exists(
          queryBuilder
            .select({ one: sql`1` })
            .from(ministryMembership)
            .where(
              sql`${eq(ministryMembership.volunteerId, volunteer.id)} and ${memberships}`,
            ),
        ),
      })
      .from(volunteer)
      .toSQL();

    expect(text).toBe(
      `select exists (select 1 from "ministry_membership" where "ministry_membership"."volunteer_id" = "volunteer"."id" and ${KIDS_MEMBERSHIPS}) from "volunteer"`,
    );
  });

  it('in a join', () => {
    const { sql: text } = queryBuilder
      .select({ total: count() })
      .from(volunteer)
      .innerJoin(ministryMembership, memberships)
      .toSQL();

    expect(text).toBe(
      `select count(*) from "volunteer" inner join "ministry_membership" on ${KIDS_MEMBERSHIPS}`,
    );
  });

  it("and takes the alias of the caller's table", () => {
    const shown = alias(ministry, 'shown_ministry');
    const visible = permissionFilter({
      access: kidsLeader,
      permission,
      table: shown,
      columns: ministryColumns,
    });
    const { sql: text } = queryBuilder
      .select({ visible })
      .from(shown)
      .where(visible)
      .toSQL();

    expect(text).toBe(
      'select (("shown_ministry"."church_id" = $1 and "shown_ministry"."id" = $2)) from "ministry" "shown_ministry" where (("shown_ministry"."church_id" = $3 and "shown_ministry"."id" = $4))',
    );
  });
});

describe('a condition it can write', () => {
  it('is one of several values, or empty', () => {
    expect(
      whereOf(
        accessWhere(
          { churchId, ministryId: { in: [kids, music] } },
          { ministryId: { isEmpty: true } },
        ),
      ),
    ).toEqual({
      where:
        '(("ministry"."church_id" = $1 and "ministry"."id" in($2, $3)) or ("ministry"."id" is null))',
      params: [churchId, kids, music],
    });
  });

  it('with a list of no values matches nothing, beside one that matches', () => {
    const nowhere = { churchId, ministryId: { in: [] } };

    expect(whereOf(accessWhere(nowhere))).toEqual({
      where: 'false',
      params: [],
    });
    expect(whereOf(accessWhere(nowhere, { churchId }))).toEqual({
      where: '(("ministry"."church_id" = $1))',
      params: [churchId],
    });
  });
});

describe('a condition it cannot write in full throws, naming the permission', () => {
  const INHERITED_NAME: string = 'constructor';
  const UNKNOWN_FORM = 'a condition has a form it does not know';

  it.each([
    { name: 'no field', condition: {}, why: 'a condition names no field' },
    {
      name: 'a field the map does not name',
      condition: { churchId, ministryAccessLevel: 'volunteer' },
      why: 'no column is named for ministryAccessLevel',
    },
    {
      name: 'a field every object inherits',
      condition: { churchId, [INHERITED_NAME]: 'x' },
      why: 'no column is named for constructor',
    },
    {
      name: 'a null value',
      condition: { churchId, ministryId: null },
      why: UNKNOWN_FORM,
    },
    {
      name: 'a missing value',
      condition: { churchId, ministryId: undefined },
      why: UNKNOWN_FORM,
    },
    {
      name: 'a null in a list',
      condition: { churchId, ministryId: { in: [kids, null] } },
      why: UNKNOWN_FORM,
    },
    {
      name: 'a list that is none',
      condition: { churchId, ministryId: { in: kids } },
      why: UNKNOWN_FORM,
    },
    {
      name: 'an unknown operator',
      condition: { churchId, ministryId: { not: kids } },
      why: UNKNOWN_FORM,
    },
    {
      name: 'an unknown operator beside a known one',
      condition: { churchId, ministryId: { in: [kids], not: kids } },
      why: UNKNOWN_FORM,
    },
    {
      name: 'a false empty',
      condition: { churchId, ministryId: { isEmpty: false } },
      why: UNKNOWN_FORM,
    },
  ])('$name', ({ condition, why }) => {
    const message = `core:ministries.view can't filter a list: ${why}`;

    expect(() => ministriesSeenBy(accessWhere(condition))).toThrow(message);
    // A condition that can be written doesn't hide it.
    expect(() =>
      ministriesSeenBy(accessWhere({ churchId }, condition)),
    ).toThrow(message);
  });

  it.each([
    { name: 'no column', ministryId: 'ministryId', named: 'ministryId' },
    {
      name: 'the name in the database',
      ministryId: 'church_id',
      named: 'church_id',
    },
  ])('and so does a map that names $name of the table', ({
    ministryId,
    named,
  }) => {
    expect(() =>
      permissionFilter({
        access: kidsLeader,
        permission,
        table: ministry,
        // @ts-expect-error not a column of this table
        columns: { churchId: 'churchId', ministryId },
      }),
    ).toThrow(
      `core:ministries.view can't filter a list: the table has no column ${named}`,
    );
  });
});

// Never run: each line must fail typecheck, or the directive itself does.
export function refusedInputs() {
  const schedules: AskedAccess<SchedulingPermissionQuestion> =
    permissionCatalog.accessFor({ heldRoles: [] });
  const people = {
    access: admin,
    permission: 'core:people.view',
    table: ministryMembership,
  } as const;
  const ministries = { access: admin, permission, table: ministry } as const;
  const shown = {
    ...ministries,
    table: alias(ministry, 'shown_ministry'),
  } as const;

  permissionFilter({ ...people, columns: ownColumns });
  permissionFilter({
    ...people,
    table: ministryInvitation,
    columns: ownColumns,
  });
  permissionFilter({
    ...people,
    table: alias(ministryInvitation, 'shown_invitation'),
    columns: ownColumns,
  });
  permissionFilter({
    access: schedules,
    permission: 'scheduling:schedules.view',
    table: ministryParticipation,
    columns: ownColumns,
  });
  permissionFilter({ ...shown, columns: ministryColumns });

  permissionFilter({
    ...people,
    // @ts-expect-error the caller's own dashboard: no list is read by it
    permission: 'core:own-dashboard.view',
    columns: ownColumns,
  });
  permissionFilter({
    ...people,
    // @ts-expect-error asked about the Church, so it says nothing of a Ministry
    permission: 'core:calendar.view',
    columns: ownColumns,
  });
  permissionFilter({
    access: schedules,
    // @ts-expect-error the caller's own schedule: no list is read by it
    permission: 'scheduling:own-schedule.view',
    table: ministryParticipation,
    columns: ownColumns,
  });
  permissionFilter({
    ...people,
    // @ts-expect-error a permission of another Module
    permission: 'scheduling:schedules.view',
    columns: ownColumns,
  });
  // @ts-expect-error the Ministry's column is not named
  permissionFilter({ ...people, columns: { churchId: 'churchId' } });
  permissionFilter({
    ...people,
    // @ts-expect-error the two columns the wrong way round
    columns: { churchId: 'ministryId', ministryId: 'churchId' },
  });
  permissionFilter({
    ...people,
    // @ts-expect-error the membership's id, not its Ministry's
    columns: { churchId: 'churchId', ministryId: 'id' },
  });
  permissionFilter({
    ...ministries,
    // @ts-expect-error another column of the Ministry
    columns: { churchId: 'churchId', ministryId: 'name' },
  });
  permissionFilter({
    ...ministries,
    // @ts-expect-error the Ministry's id in place of the Church's
    columns: { churchId: 'id', ministryId: 'id' },
  });
  permissionFilter({
    ...shown,
    // @ts-expect-error a column of another table
    columns: { churchId: 'churchId', ministryId: 'ministryId' },
  });
  permissionFilter({
    ...ministries,
    // @ts-expect-error a column in place of its name
    columns: { churchId: ministry.churchId, ministryId: ministry.id },
  });
}
