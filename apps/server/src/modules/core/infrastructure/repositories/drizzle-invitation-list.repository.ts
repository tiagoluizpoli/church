import {
  invitation as churchInvitation,
  identityAudit,
  ministry,
  ministryInvitation,
  ministryInvitationRole,
  outboxInvitationSubject,
  outboxMessage,
  role,
  user,
} from '@church/db';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias, unionAll } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type {
  GetInvitationInput,
  InvitationListRepository,
  ListInvitationsInput,
} from '../../domain/contracts/infrastructure/invitation-list.repository';
import type {
  InvitationClosure,
  InvitationDetailRow,
  InvitationEmailDelivery,
  InvitationListCounts,
  InvitationListKind,
  InvitationListOptions,
  InvitationListRole,
  InvitationListRow,
  InvitationListRowsPage,
} from '../../domain/entities/invitation-list-item';
import type { MinistryAccessLevel } from '../../domain/entities/ministry-membership';
import { MinistryInvitationNotFoundError } from '../../domain/errors/ministry-invitation-not-found';
import {
  decodeInvitationListCursor,
  encodeInvitationListCursor,
} from '../../domain/invitation-list-cursor';
import type { InvitationListAccess } from '../../domain/permissions/core-access';
import { projectInvitationEmailDelivery } from '../../domain/services/invitations/invitation-email-delivery';
import type {
  ChurchStatus,
  ClosureAudit,
  ClosuresInput,
  CountScopeInput,
  DecorateInput,
  DeliveryFacts,
  DeliveryLookupInput,
  DrizzleInvitationListRepositoryInput,
  FilterOptionsInput,
  InvitationScopeInput,
  MatchesStatusInput,
  OffersPageInput,
  OrderKeyInput,
  RolesByInvitationInput,
  StateConditionsInput,
} from './drizzle-invitation-list.repository.types';
import { containsPattern, getClient } from './helpers';
import { permissionFilter } from './permission-filter';
import type { AnyDrizzleDb } from '@/shared/infrastructure/repositories/drizzle-db.types';

const NO_OFFERS: InvitationListCounts = { pending: 0, expired: 0, closed: 0 };

/** Each display word as a condition on either offer table; accepted offers match none. */
function stateConditions({
  status,
  expiresAt,
  now,
  outstanding,
}: StateConditionsInput): Record<keyof InvitationListCounts, SQL> {
  return {
    pending: and(
      sql`${status} = 'pending'`,
      sql`${expiresAt} > ${now}`,
      outstanding,
    ) as SQL,
    expired: and(
      sql`${status} = 'pending'`,
      sql`${expiresAt} <= ${now}`,
      outstanding,
    ) as SQL,
    closed: sql`${status} in ('rejected', 'canceled')`,
  };
}

/**
 * An admin invitation has no Ministry to filter by, so the gatekeeper is asked
 * once about one with none. The same answer tells the Church half of a pair.
 */
function seesAdminOffers({ churchId, visibleTo }: InvitationScopeInput) {
  const { access, permission } = visibleTo;
  return access.can({ permission, record: { churchId, ministryId: null } });
}

const inviter = alias(user, 'inviter');
const invitee = alias(user, 'invitee');

/** A row in any of the wanted display words. */
function matchesStatus({
  statuses,
  ...input
}: MatchesStatusInput): SQL | undefined {
  const states = stateConditions(input);
  return or(...statuses.map((word) => states[word]));
}

/** Closed storage words onto one invitation's own status words. */
const DISPLAY_STATUS = {
  accepted: 'accepted',
  rejected: 'declined',
  canceled: 'revoked',
} as const;

/** An exact instant for the order key: microseconds, as Postgres stores it. */
const micros = (instant: SQL) =>
  sql`(extract(epoch from ${instant}) * 1000000)::bigint`;

/**
 * The list order as ascending columns: open rows (stored pending, expired included) by expiry,
 * then closed rows newest-closed first (the key negates the stamp), then unstamped closed rows.
 */
function orderKey({ status, expiresAt, closedAt }: OrderKeyInput) {
  return {
    group:
      sql<number>`CASE WHEN ${status} = 'pending' THEN 0 WHEN ${closedAt} IS NOT NULL THEN 1 ELSE 2 END`
        .mapWith(Number)
        .as('sort_group'),
    sortKey:
      sql<string>`CASE WHEN ${status} = 'pending' THEN ${micros(expiresAt)} WHEN ${closedAt} IS NOT NULL THEN -${micros(closedAt)} ELSE 0 END`
        .mapWith(String)
        .as('sort_key'),
  };
}

/** The Ministry Invitations the caller may see. */
const visibleMinistryOffers = (visibleTo: InvitationListAccess) =>
  permissionFilter({
    ...visibleTo,
    table: ministryInvitation,
    columns: { churchId: 'churchId', ministryId: 'ministryId' },
  });

export class DrizzleInvitationListRepository
  implements InvitationListRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleInvitationListRepositoryInput) {
    this.db = db;
  }

  async list({
    churchId,
    visibleTo,
    filters,
    cursor,
    limit,
    now,
  }: ListInvitationsInput): Promise<InvitationListRowsPage> {
    const position = cursor
      ? decodeInvitationListCursor({ cursor })
      : undefined;
    if (cursor && !position) throw new Error('Invalid invitation cursor');

    const adminOffers = seesAdminOffers({ churchId, visibleTo });
    const options = await this.filterOptions({
      churchId,
      visibleTo,
      adminOffers,
    });
    // One answer for missing, archived, foreign and unmanaged Ministries.
    if (
      filters.ministryId &&
      !options.ministries.some(({ id }) => id === filters.ministryId)
    ) {
      throw new MinistryInvitationNotFoundError();
    }
    const countsPromise = this.countVisible({
      churchId,
      visibleTo,
      adminOffers,
      now,
    });

    const merged = await this.offersPage({
      churchId,
      limit: limit + 1,
      position,
      filters,
      now,
      visibleTo,
      wantsMinistryRows: filters.invitedAs !== 'admin',
      wantsChurchRows:
        adminOffers &&
        !filters.ministryId &&
        (!filters.invitedAs || filters.invitedAs === 'admin'),
    });
    const page = merged.slice(0, limit);

    const detailed = await this.decorate({
      churchId,
      adminOffers,
      now,
      rows: page.map(({ group: _group, sortKey: _key, ...row }) => row),
    });
    // The list's words: declined and revoked are one `closed`, and accepted never lists.
    const items: InvitationListRow[] = detailed.map((row) => ({
      ...row,
      displayStatus:
        row.displayStatus === 'pending' || row.displayStatus === 'expired'
          ? row.displayStatus
          : 'closed',
    }));
    const last = page.at(-1);
    return {
      items,
      options,
      counts: await countsPromise,
      nextCursor:
        merged.length > limit && last
          ? encodeInvitationListCursor({
              group: last.group,
              sortKey: last.sortKey,
              kind: last.kind,
              id: last.id,
            })
          : undefined,
    };
  }

  async get({
    churchId,
    visibleTo,
    kind,
    id,
    now,
  }: GetInvitationInput): Promise<InvitationDetailRow | undefined> {
    const adminOffers = seesAdminOffers({ churchId, visibleTo });
    // Ministry ids are UUIDs; anything else cannot exist, and must not reach the query.
    if (kind === 'ministry' && !z.uuid().safeParse(id).success) return;
    if (kind === 'church' && !adminOffers) return;
    const [row] = await this.offersPage({
      churchId,
      limit: 1,
      filters: { status: [] },
      now,
      id,
      visibleTo,
      wantsMinistryRows: kind === 'ministry',
      wantsChurchRows: kind === 'church',
    });
    if (!row) return;
    const { group: _group, sortKey: _key, ...offer } = row;
    const [item] = await this.decorate({
      churchId,
      adminOffers,
      now,
      rows: [offer],
    });
    return item;
  }

  /** Adds each row's roles, deliveries and closure, and the Church half only for who sees admin invitations. */
  private async decorate({
    churchId,
    adminOffers,
    now,
    rows,
  }: DecorateInput): Promise<InvitationDetailRow[]> {
    const ministryPage = rows.filter((row) => row.kind === 'ministry');
    const [roles, { latest: deliveries, lastSent, lastResent }, closures] =
      await Promise.all([
        this.rolesByInvitation({ ids: ministryPage.map((r) => r.id) }),
        this.latestDeliveries({
          churchId,
          ministryInvitationIds: ministryPage.map((row) => row.id),
          churchInvitationIds: rows
            .filter((row) => row.kind === 'church')
            .map((row) => row.id),
          pairedParents: new Map(
            ministryPage.flatMap((row) =>
              row.churchInvitationId ? [[row.id, row.churchInvitationId]] : [],
            ),
          ),
        }),
        this.closures({ churchId, rows }),
      ]);

    return rows.map(({ closureFacts: _facts, ...row }) => ({
      ...row,
      churchInvitationId: adminOffers ? row.churchInvitationId : undefined,
      churchAccessLevel: adminOffers ? row.churchAccessLevel : undefined,
      roles: roles.get(row.id) ?? [],
      displayStatus:
        row.status === 'pending'
          ? row.expiresAt.getTime() <= now.getTime()
            ? 'expired'
            : 'pending'
          : DISPLAY_STATUS[row.status],
      closure: closures.get(`${row.kind}:${row.id}`),
      emailDelivery: deliveries.get(`${row.kind}:${row.id}`) ?? {
        state: 'unavailable',
      },
      lastSentAt: lastSent.get(`${row.kind}:${row.id}`),
      lastResentAt: lastResent.get(`${row.kind}:${row.id}`),
    }));
  }

  /** Per-status totals of all the caller may see, in one aggregate per offer table; the filters and cursor never apply. */
  private async countVisible({
    churchId,
    visibleTo,
    adminOffers,
    now,
  }: CountScopeInput): Promise<InvitationListCounts> {
    const tally = (input: Omit<StateConditionsInput, 'now'>) => {
      const states = stateConditions({ ...input, now });
      const when = (condition: SQL) =>
        sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
      return {
        pending: when(states.pending),
        expired: when(states.expired),
        closed: when(states.closed),
      };
    };
    const client = getClient({ db: this.db });
    const [[ministryRow], [churchRow]] = await Promise.all([
      // list-order: aggregate tally: one row
      client
        .select(
          tally({
            status: sql`${ministryInvitation.status}`,
            expiresAt: sql`${ministryInvitation.expiresAt}`,
            // Outstanding offers die with their Ministry; its history stays countable.
            outstanding: isNull(ministry.deletedAt),
          }),
        )
        .from(ministryInvitation)
        .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
        .where(
          and(
            eq(ministryInvitation.churchId, churchId),
            visibleMinistryOffers(visibleTo),
          ),
        ),
      adminOffers
        ? // list-order: aggregate tally: one row
          client
            .select(
              tally({
                status: sql`${churchInvitation.status}`,
                expiresAt: sql`${churchInvitation.expiresAt}`,
              }),
            )
            .from(churchInvitation)
            .where(
              and(
                eq(churchInvitation.organizationId, churchId),
                eq(churchInvitation.offeredAccessRole, 'admin'),
              ),
            )
        : Promise.resolve([NO_OFFERS]),
    ]);
    const a = ministryRow ?? NO_OFFERS;
    const b = churchRow ?? NO_OFFERS;
    return {
      pending: a.pending + b.pending,
      expired: a.expired + b.expired,
      closed: a.closed + b.closed,
    };
  }

  /** The Ministries the caller may filter by (active only) and the grant types they may see. */
  private async filterOptions({
    churchId,
    visibleTo,
    adminOffers,
  }: FilterOptionsInput): Promise<InvitationListOptions> {
    const ministries = await getClient({ db: this.db })
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
          permissionFilter({
            ...visibleTo,
            table: ministry,
            columns: { churchId: 'churchId', ministryId: 'id' },
          }),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    return {
      ministries,
      invitedAs: adminOffers
        ? ['admin', 'leader', 'volunteer']
        : ['leader', 'volunteer'],
    };
  }

  /** Who closed each page row and when, from the audit trail where it exists and the recorded stamps otherwise. */
  private async closures({
    churchId,
    rows,
  }: ClosuresInput): Promise<Map<string, InvitationClosure>> {
    const closed = rows.filter((row) => row.closureFacts.status !== 'pending');
    const ministryClosed = closed.filter((row) => row.kind === 'ministry');
    const audits = new Map<string, ClosureAudit>();
    if (ministryClosed.length > 0) {
      const auditRows = await getClient({ db: this.db })
        .select({
          invitationId: identityAudit.ministryInvitationId,
          action: identityAudit.action,
          actorId: identityAudit.actorId,
          at: identityAudit.timestamp,
          reason: identityAudit.reason,
        })
        .from(identityAudit)
        .where(
          and(
            eq(identityAudit.churchId, churchId),
            inArray(
              identityAudit.ministryInvitationId,
              ministryClosed.map((row) => row.id),
            ),
            inArray(identityAudit.action, [
              'acceptance',
              'ministry_acceptance',
              'decline',
            ]),
          ),
        )
        .orderBy(desc(identityAudit.timestamp), desc(identityAudit.id));
      for (const audit of auditRows) {
        const row = ministryClosed.find((r) => r.id === audit.invitationId);
        const wanted =
          row?.closureFacts.status === 'rejected' ? 'decline' : null;
        const isDecline = audit.action === 'decline';
        if (!row || (wanted ? !isDecline : isDecline)) continue;
        if (!audits.has(audit.invitationId as string)) {
          audits.set(audit.invitationId as string, audit);
        }
      }
    }

    const actorIds = new Set<string>();
    for (const row of closed) {
      const audit = row.kind === 'ministry' ? audits.get(row.id) : undefined;
      const id = audit ? audit.actorId : row.closureFacts.actorId;
      if (id) actorIds.add(id);
    }
    const names = new Map<string, string>();
    if (actorIds.size > 0) {
      // list-order: read into a Map of names by user id
      const users = await getClient({ db: this.db })
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(inArray(user.id, [...actorIds]));
      for (const found of users) names.set(found.id, found.name);
    }

    const result = new Map<string, InvitationClosure>();
    for (const row of closed) {
      const audit = row.kind === 'ministry' ? audits.get(row.id) : undefined;
      // The audit row is the word when it exists: never another user's stamp.
      const actorId = audit ? audit.actorId : row.closureFacts.actorId;
      const at = audit?.at ?? row.closureFacts.at;
      const actorName = actorId ? names.get(actorId) : undefined;
      // An audit row always named its actor: an empty one is a Person who
      // deleted their account (spec #1545).
      const deletedActor = audit !== undefined && actorId === null;
      result.set(`${row.kind}:${row.id}`, {
        actor:
          actorId && actorName
            ? { id: actorId, name: actorName }
            : deletedActor
              ? { id: null, name: null }
              : undefined,
        at: at ?? undefined,
        reason: audit?.reason ?? row.closureFacts.reason,
      });
    }
    return result;
  }

  /** One page of both kinds in the list's total order, filtered, ordered and limited in one statement. */
  private async offersPage({
    churchId,
    limit,
    position,
    filters,
    now,
    visibleTo,
    wantsMinistryRows,
    wantsChurchRows,
    id,
  }: OffersPageInput) {
    const client = getClient({ db: this.db });
    const ministryClosedAt = sql`CASE ${ministryInvitation.status} WHEN 'accepted' THEN ${ministryInvitation.acceptedAt} WHEN 'rejected' THEN ${ministryInvitation.declinedAt} WHEN 'canceled' THEN ${ministryInvitation.canceledAt} END`;
    const ministryRows = client
      .select({
        kind: sql<InvitationListKind>`'ministry'`.as('kind'),
        id: sql<string>`${ministryInvitation.id}::text`.as('id'),
        churchInvitationId: sql<
          string | null
        >`${ministryInvitation.churchInvitationId}`.as('church_invitation_id'),
        ministryId: sql<string | null>`${ministryInvitation.ministryId}`.as(
          'ministry_id',
        ),
        ministryName: sql<string | null>`${ministry.name}`.as('ministry_name'),
        ministryAccessLevel:
          sql<MinistryAccessLevel | null>`${ministryInvitation.ministryAccessLevel}::text`.as(
            'ministry_access_level',
          ),
        email:
          sql<string>`COALESCE(${invitee.email}, ${churchInvitation.email}, '')`.as(
            'email',
          ),
        offeredAccessRole: sql<
          string | null
        >`${churchInvitation.offeredAccessRole}`.as('offered_access_role'),
        churchStatus: sql<string | null>`${churchInvitation.status}`.as(
          'church_status',
        ),
        inviterId: sql<string | null>`${inviter.id}`.as('inviter_id'),
        inviterName: sql<string | null>`${inviter.name}`.as('inviter_name'),
        createdAt: sql<Date>`${ministryInvitation.createdAt}`
          .mapWith(ministryInvitation.createdAt)
          .as('created_at'),
        expiresAt: sql<Date>`${ministryInvitation.expiresAt}`
          .mapWith(ministryInvitation.expiresAt)
          .as('expires_at'),
        status: sql<ChurchStatus>`${ministryInvitation.status}::text`.as(
          'status',
        ),
        closedAt: sql<Date | null>`${ministryClosedAt}`
          .mapWith(ministryInvitation.canceledAt)
          .as('closed_at'),
        // The decliner of a Ministry offer comes from the audit trail.
        closedById: sql<
          string | null
        >`CASE WHEN ${ministryInvitation.status} = 'canceled' THEN ${ministryInvitation.canceledById} END`.as(
          'closed_by_id',
        ),
        closeReason: sql<
          string | null
        >`CASE WHEN ${ministryInvitation.status} = 'canceled' THEN ${ministryInvitation.cancelReason}::text END`.as(
          'close_reason',
        ),
        ...orderKey({
          status: sql`${ministryInvitation.status}`,
          expiresAt: sql`${ministryInvitation.expiresAt}`,
          closedAt: ministryClosedAt,
        }),
      })
      .from(ministryInvitation)
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      // Left: an offer whose sender deleted their account stays (spec #1545).
      .leftJoin(inviter, eq(inviter.id, ministryInvitation.inviterId))
      .leftJoin(invitee, eq(invitee.id, ministryInvitation.inviteeUserId))
      .leftJoin(
        churchInvitation,
        eq(churchInvitation.id, ministryInvitation.churchInvitationId),
      )
      .where(
        and(
          wantsMinistryRows ? undefined : sql`false`,
          eq(ministryInvitation.churchId, churchId),
          // One offer by id reads in any status, accepted included; a Church id is not a UUID.
          id
            ? wantsMinistryRows
              ? eq(ministryInvitation.id, id)
              : undefined
            : matchesStatus({
                statuses: filters.status,
                status: sql`${ministryInvitation.status}`,
                expiresAt: sql`${ministryInvitation.expiresAt}`,
                now,
                // Outstanding offers die with their Ministry; its history stays readable.
                outstanding: isNull(ministry.deletedAt),
              }),
          visibleMinistryOffers(visibleTo),
          filters.ministryId
            ? eq(ministryInvitation.ministryId, filters.ministryId)
            : undefined,
          filters.invitedAs && filters.invitedAs !== 'admin'
            ? eq(ministryInvitation.ministryAccessLevel, filters.invitedAs)
            : undefined,
          filters.email
            ? ilike(
                sql`COALESCE(${invitee.email}, ${churchInvitation.email})`,
                containsPattern({ value: filters.email }),
              )
            : undefined,
        ),
      );

    const churchClosedAt = sql`CASE ${churchInvitation.status} WHEN 'accepted' THEN ${churchInvitation.acceptedAt} WHEN 'rejected' THEN ${churchInvitation.declinedAt} WHEN 'canceled' THEN ${churchInvitation.canceledAt} END`;
    const churchRows = client
      .select({
        kind: sql<InvitationListKind>`'church'`.as('kind'),
        id: sql<string>`${churchInvitation.id}`.as('id'),
        churchInvitationId: sql<string | null>`${churchInvitation.id}`.as(
          'church_invitation_id',
        ),
        ministryId: sql<string | null>`NULL::uuid`.as('ministry_id'),
        ministryName: sql<string | null>`NULL::text`.as('ministry_name'),
        ministryAccessLevel: sql<MinistryAccessLevel | null>`NULL::text`.as(
          'ministry_access_level',
        ),
        email: sql<string>`${churchInvitation.email}`.as('email'),
        offeredAccessRole: sql<string | null>`'admin'`.as(
          'offered_access_role',
        ),
        churchStatus: sql<string | null>`NULL::text`.as('church_status'),
        inviterId: sql<string | null>`${inviter.id}`.as('inviter_id'),
        inviterName: sql<string | null>`${inviter.name}`.as('inviter_name'),
        createdAt: sql<Date>`${churchInvitation.createdAt}`
          .mapWith(churchInvitation.createdAt)
          .as('created_at'),
        expiresAt: sql<Date>`${churchInvitation.expiresAt}`
          .mapWith(churchInvitation.expiresAt)
          .as('expires_at'),
        status: sql<ChurchStatus>`${churchInvitation.status}`.as('status'),
        closedAt: sql<Date | null>`${churchClosedAt}`
          .mapWith(churchInvitation.canceledAt)
          .as('closed_at'),
        closedById: sql<
          string | null
        >`CASE ${churchInvitation.status} WHEN 'accepted' THEN ${churchInvitation.acceptedById} WHEN 'rejected' THEN ${churchInvitation.declinedById} WHEN 'canceled' THEN ${churchInvitation.canceledById} END`.as(
          'closed_by_id',
        ),
        closeReason: sql<
          string | null
        >`CASE WHEN ${churchInvitation.status} = 'canceled' THEN ${churchInvitation.cancelReason}::text END`.as(
          'close_reason',
        ),
        ...orderKey({
          status: sql`${churchInvitation.status}`,
          expiresAt: sql`${churchInvitation.expiresAt}`,
          closedAt: churchClosedAt,
        }),
      })
      .from(churchInvitation)
      // Left: a grant whose sender deleted their account stays (spec #1545).
      .leftJoin(inviter, eq(inviter.id, churchInvitation.inviterId))
      .where(
        and(
          wantsChurchRows ? undefined : sql`false`,
          eq(churchInvitation.organizationId, churchId),
          id
            ? wantsChurchRows
              ? eq(churchInvitation.id, id)
              : undefined
            : matchesStatus({
                statuses: filters.status,
                status: sql`${churchInvitation.status}`,
                expiresAt: sql`${churchInvitation.expiresAt}`,
                now,
              }),
          eq(churchInvitation.offeredAccessRole, 'admin'),
          filters.email
            ? ilike(
                churchInvitation.email,
                containsPattern({ value: filters.email }),
              )
            : undefined,
        ),
      );

    const offers = unionAll(ministryRows, churchRows).as('offers');
    // Better Auth ids are text and must compare byte-wise; UUID text already does.
    const byteId = sql`${offers.id} COLLATE "C"`;
    const rows = await client
      .select()
      .from(offers)
      .where(
        position
          ? sql`(${offers.group}, ${offers.sortKey}, ${offers.kind}, ${byteId}) > (${position.group}::int, ${position.sortKey}::bigint, ${position.kind}::text, ${position.id}::text COLLATE "C")`
          : undefined,
      )
      .orderBy(offers.group, offers.sortKey, offers.kind, byteId)
      .limit(limit);

    return rows.map((row) => ({
      kind: row.kind,
      id: row.id,
      churchInvitationId: row.churchInvitationId ?? undefined,
      ministryId: row.ministryId ?? undefined,
      ministryName: row.ministryName ?? undefined,
      email: row.email,
      churchAccessLevel:
        row.offeredAccessRole === 'admin' ? ('admin' as const) : undefined,
      parentPending:
        row.churchStatus === null || row.churchStatus === 'pending',
      ministryAccessLevel: row.ministryAccessLevel ?? undefined,
      invitedBy: { id: row.inviterId, name: row.inviterName },
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      status: row.status,
      group: row.group,
      sortKey: row.sortKey,
      closureFacts: {
        status: row.status,
        at: row.closedAt ?? undefined,
        actorId: row.closedById ?? undefined,
        reason: row.closeReason ?? undefined,
      },
    }));
  }

  /** Roles are read apart from the page rows so they can never multiply them. */
  private async rolesByInvitation({
    ids,
  }: RolesByInvitationInput): Promise<Map<string, InvitationListRole[]>> {
    const byInvitation = new Map<string, InvitationListRole[]>();
    if (ids.length === 0) return byInvitation;
    const rows = await getClient({ db: this.db })
      .select({
        invitationId: ministryInvitationRole.ministryInvitationId,
        id: role.id,
        name: role.name,
      })
      .from(ministryInvitationRole)
      .innerJoin(role, eq(role.id, ministryInvitationRole.roleId))
      .where(inArray(ministryInvitationRole.ministryInvitationId, ids))
      .orderBy(asc(role.name), asc(role.id));
    for (const row of rows) {
      const list = byInvitation.get(row.invitationId) ?? [];
      list.push({ id: row.id, name: row.name });
      byInvitation.set(row.invitationId, list);
    }
    return byInvitation;
  }

  /**
   * The latest outbox row per offer and, apart from it, the latest send the
   * sender actually confirmed (a later failed attempt does not erase it),
   * keyed `<kind>:<id>`; an offer with none is absent.
   */
  private async latestDeliveries({
    churchId,
    ministryInvitationIds,
    churchInvitationIds,
    pairedParents,
  }: DeliveryLookupInput): Promise<DeliveryFacts> {
    const latest = new Map<string, InvitationEmailDelivery>();
    const lastSent = new Map<string, Date>();
    const lastResent = new Map<string, Date>();
    const offerIds = [
      ...new Set([...churchInvitationIds, ...pairedParents.values()]),
    ];
    const subjectIds = [...ministryInvitationIds, ...offerIds];
    if (subjectIds.length === 0) return { latest, lastSent, lastResent };

    const subject = outboxInvitationSubject(outboxMessage.payload);
    // Mirrors the rows `projectInvitationEmailDelivery` reads as sent with a time.
    const isSent = sql<boolean>`CASE WHEN ${outboxMessage.kind} = 'notification' THEN ${outboxMessage.channelOutcomes} ->> 'email' = 'delivered' AND COALESCE(${outboxMessage.emailDeliveredAt}, ${outboxMessage.sentAt}) IS NOT NULL ELSE ${outboxMessage.status} = 'sent' AND ${outboxMessage.sentAt} IS NOT NULL END`;
    const newestFirst = sql`${outboxMessage.createdAt} DESC, ${outboxMessage.id} DESC`;
    const client = getClient({ db: this.db });
    const ranked = client
      .select({
        id: outboxMessage.id,
        subjectId: subject.as('subject_id'),
        kind: outboxMessage.kind,
        status: outboxMessage.status,
        channelOutcomes: outboxMessage.channelOutcomes,
        sentAt: outboxMessage.sentAt,
        emailDeliveredAt: outboxMessage.emailDeliveredAt,
        createdAt: outboxMessage.createdAt,
        isSent: isSent.as('is_sent'),
        rank: sql<number>`row_number() OVER (PARTITION BY ${subject} ORDER BY ${newestFirst})`.as(
          'rank',
        ),
        // 1 only for a subject's first email; any later row is a resend.
        firstRank:
          sql<number>`row_number() OVER (PARTITION BY ${subject} ORDER BY ${outboxMessage.createdAt} ASC, ${outboxMessage.id} ASC)`.as(
            'first_rank',
          ),
        sentRank:
          sql<number>`row_number() OVER (PARTITION BY ${subject}, ${isSent} ORDER BY ${newestFirst})`.as(
            'sent_rank',
          ),
      })
      .from(outboxMessage)
      .where(
        and(
          eq(outboxMessage.churchId, churchId),
          inArray(subject, subjectIds),
          or(
            inArray(outboxMessage.kind, [
              'invitation.chained',
              'invitation.church-bootstrap',
            ]),
            sql`${outboxMessage.kind} = 'notification' AND ${outboxMessage.payload} ->> 'kind' = 'ministry_invitation'`,
          ),
        ),
      )
      .as('ranked');
    // Per subject: its newest row and its newest sent row, nothing else.
    const rows = await client
      .select()
      .from(ranked)
      .where(
        or(
          eq(ranked.rank, 1),
          and(eq(ranked.isSent, true), eq(ranked.sentRank, 1)),
        ),
      )
      .orderBy(desc(ranked.createdAt), desc(ranked.id));

    for (const row of rows) {
      // An admin-upgraded pair's halves are delivered by the offer's one T1.
      const subjects =
        row.kind === 'invitation.church-bootstrap'
          ? [
              `church:${row.subjectId}`,
              ...[...pairedParents]
                .filter(([, parent]) => parent === row.subjectId)
                .map(([halfId]) => `ministry:${halfId}`),
            ]
          : [`ministry:${row.subjectId}`];
      const delivery = projectInvitationEmailDelivery({
        kind: row.kind,
        status: row.status,
        channelOutcomes: row.channelOutcomes as Record<string, string> | null,
        sentAt: row.sentAt,
        emailDeliveredAt: row.emailDeliveredAt,
      });
      for (const subject of subjects) {
        if (!latest.has(subject)) latest.set(subject, delivery);
        if (
          delivery.state === 'sent' &&
          delivery.sentAt &&
          !lastSent.has(subject)
        ) {
          lastSent.set(subject, delivery.sentAt);
          if (Number(row.firstRank) > 1)
            lastResent.set(subject, delivery.sentAt);
        }
      }
    }
    return { latest, lastSent, lastResent };
  }
}
