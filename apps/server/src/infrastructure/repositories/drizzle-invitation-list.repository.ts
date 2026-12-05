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
  lt,
  lte,
  or,
  type SQL,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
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
  InvitationListOptions,
  InvitationListRole,
  InvitationListRow,
  InvitationListRowsPage,
} from '../../domain/entities/invitation-list-item';
import { MinistryInvitationNotFoundError } from '../../domain/errors/ministry-invitation-not-found';
import {
  decodeInvitationListCursor,
  encodeInvitationListCursor,
} from '../../domain/invitation-list-cursor';
import { projectInvitationEmailDelivery } from '../../domain/services/invitations/invitation-email-delivery';
import type { AnyDrizzleDb } from './drizzle-db.types';
import type {
  AfterCursorInput,
  ChurchStatus,
  ClosureFacts,
  ClosuresInput,
  CountScopeInput,
  DecorateInput,
  DeliveryFacts,
  DeliveryLookupInput,
  DrizzleInvitationListRepositoryInput,
  FilterOptionsInput,
  IsBeforeInput,
  KindQueryInput,
  MatchesStatusInput,
  MinistryQueryInput,
  RolesByInvitationInput,
  StateConditionsInput,
} from './drizzle-invitation-list.repository.types';
import { containsPattern, getClient } from './helpers';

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

/** Closed storage words onto one invitation's own status words. */
const DISPLAY_STATUS = {
  accepted: 'accepted',
  rejected: 'declined',
  canceled: 'revoked',
} as const;

const inviter = alias(user, 'inviter');
const invitee = alias(user, 'invitee');

/** Newest first; equal Instants fall back to kind then id, compared byte-wise like the SQL `COLLATE "C"`. */
function isBefore({ a, b }: IsBeforeInput): boolean {
  const time = b.createdAt.getTime() - a.createdAt.getTime();
  if (time !== 0) return time < 0;
  if (a.kind !== b.kind) return a.kind > b.kind;
  return a.id > b.id;
}

/** A row in any of the wanted display words. */
function matchesStatus({
  statuses,
  ...input
}: MatchesStatusInput): SQL | undefined {
  const states = stateConditions(input);
  return or(...statuses.map((word) => states[word]));
}

/** Rows strictly after the cursor in the newest-first order, for one kind. */
function afterCursor({
  kind,
  position,
  createdAt,
  id,
}: AfterCursorInput): SQL | undefined {
  if (!position) return undefined;
  // Same-Instant rows of a later-sorting kind were already served.
  if (kind > position.kind) return lt(createdAt, position.createdAt);
  if (kind < position.kind) return lte(createdAt, position.createdAt);
  return or(
    lt(createdAt, position.createdAt),
    and(
      eq(createdAt, position.createdAt),
      // Better Auth ids are text and must compare byte-wise, like `isBefore`; UUIDs already do.
      kind === 'church'
        ? sql`${id} COLLATE "C" < ${position.id} COLLATE "C"`
        : sql`${id} < ${position.id}`,
    ),
  );
}

export class DrizzleInvitationListRepository
  implements InvitationListRepository
{
  private readonly db: AnyDrizzleDb;

  constructor({ db }: DrizzleInvitationListRepositoryInput) {
    this.db = db;
  }

  async list({
    churchId,
    scope,
    filters,
    cursor,
    limit,
    now,
  }: ListInvitationsInput): Promise<InvitationListRowsPage> {
    const position = cursor
      ? decodeInvitationListCursor({ cursor })
      : undefined;
    if (cursor && !position) throw new Error('Invalid invitation cursor');

    const isAdmin = scope.kind === 'church';
    const options = await this.filterOptions({ churchId, scope });
    // One answer for missing, archived, foreign and unmanaged Ministries.
    if (
      filters.ministryId &&
      !options.ministries.some(({ id }) => id === filters.ministryId)
    ) {
      throw new MinistryInvitationNotFoundError();
    }
    const ministryIds = isAdmin ? undefined : scope.ministryIds;
    if (ministryIds?.length === 0) {
      return { items: [], options, counts: NO_OFFERS };
    }
    const countsPromise = this.countScope({ churchId, scope, now });

    const query = { churchId, limit: limit + 1, position, filters, now };
    const wantsMinistryRows = filters.invitedAs !== 'admin';
    // Standalone admin grants are never visible to a Ministry leader, and carry no Ministry.
    const wantsChurchRows =
      isAdmin &&
      !filters.ministryId &&
      (!filters.invitedAs || filters.invitedAs === 'admin');
    const [ministryRows, churchRows] = await Promise.all([
      wantsMinistryRows ? this.ministryOffers({ ...query, ministryIds }) : [],
      wantsChurchRows ? this.adminChurchGrants(query) : [],
    ]);

    const merged = [...ministryRows, ...churchRows]
      .sort((a, b) => (isBefore({ a, b }) ? -1 : 1))
      .slice(0, limit + 1);
    const page = merged.slice(0, limit);

    const detailed = await this.decorate({
      churchId,
      isAdmin,
      now,
      rows: page,
    });
    // The list's words: declined and revoked are one `closed`, and accepted never lists.
    const items: InvitationListRow[] = detailed.map((row) => ({
      ...row,
      displayStatus:
        row.displayStatus === 'pending' || row.displayStatus === 'expired'
          ? row.displayStatus
          : 'closed',
    }));
    const last = items.at(-1);
    return {
      items,
      options,
      counts: await countsPromise,
      nextCursor:
        merged.length > limit && last
          ? encodeInvitationListCursor({
              createdAt: last.createdAt,
              kind: last.kind,
              id: last.id,
            })
          : undefined,
    };
  }

  async get({
    churchId,
    scope,
    kind,
    id,
    now,
  }: GetInvitationInput): Promise<InvitationDetailRow | undefined> {
    const isAdmin = scope.kind === 'church';
    // Ministry ids are UUIDs; anything else cannot exist, and must not reach the query.
    if (kind === 'ministry' && !z.uuid().safeParse(id).success) return;
    // Standalone admin grants are never visible to a Ministry leader.
    if (kind === 'church' && !isAdmin) return;
    const query = {
      churchId,
      limit: 1,
      filters: { status: [] },
      now,
      id,
    };
    const [row] =
      kind === 'ministry'
        ? await this.ministryOffers({
            ...query,
            ministryIds: isAdmin ? undefined : scope.ministryIds,
          })
        : await this.adminChurchGrants(query);
    if (!row) return;
    const [item] = await this.decorate({ churchId, isAdmin, now, rows: [row] });
    return item;
  }

  /** Adds each row's roles, deliveries and closure, hiding Church-wide facts from a leader. */
  private async decorate({
    churchId,
    isAdmin,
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
      // A leader must not learn the Church-wide grant behind a paired offer.
      churchInvitationId: isAdmin ? row.churchInvitationId : undefined,
      churchAccessLevel: isAdmin ? row.churchAccessLevel : undefined,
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

  /** Per-status totals for the whole scope in one aggregate per offer table; the filters and cursor never apply. */
  private async countScope({
    churchId,
    scope,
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
            scope.kind === 'ministries'
              ? inArray(ministryInvitation.ministryId, scope.ministryIds)
              : undefined,
          ),
        ),
      // Standalone admin grants are never visible to a Ministry leader.
      scope.kind === 'church'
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
                eq(churchInvitation.role, 'admin'),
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
    scope,
  }: FilterOptionsInput): Promise<InvitationListOptions> {
    const isAdmin = scope.kind === 'church';
    const ministries = await getClient({ db: this.db })
      .select({ id: ministry.id, name: ministry.name })
      .from(ministry)
      .where(
        and(
          eq(ministry.churchId, churchId),
          isNull(ministry.deletedAt),
          isAdmin ? undefined : inArray(ministry.id, scope.ministryIds),
        ),
      )
      .orderBy(asc(ministry.name), asc(ministry.id));
    return {
      ministries,
      invitedAs: isAdmin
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
    const audits = new Map<
      string,
      { actorId: string; at: Date; reason: string | null }
    >();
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
      const id = audit?.actorId ?? row.closureFacts.actorId;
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
      const actorId = audit?.actorId ?? row.closureFacts.actorId;
      const at = audit?.at ?? row.closureFacts.at;
      const actorName = actorId ? names.get(actorId) : undefined;
      result.set(`${row.kind}:${row.id}`, {
        actor:
          actorId && actorName ? { id: actorId, name: actorName } : undefined,
        at: at ?? undefined,
        reason: audit?.reason ?? row.closureFacts.reason,
      });
    }
    return result;
  }

  private async ministryOffers({
    churchId,
    limit,
    position,
    ministryIds,
    filters,
    now,
    id,
  }: MinistryQueryInput) {
    const rows = await getClient({ db: this.db })
      .select({
        id: ministryInvitation.id,
        churchInvitationId: ministryInvitation.churchInvitationId,
        ministryId: ministryInvitation.ministryId,
        ministryName: ministry.name,
        ministryAccessLevel: ministryInvitation.ministryAccessLevel,
        inviteeEmail: invitee.email,
        churchEmail: churchInvitation.email,
        churchRole: churchInvitation.role,
        churchStatus: churchInvitation.status,
        inviterId: inviter.id,
        inviterName: inviter.name,
        createdAt: ministryInvitation.createdAt,
        expiresAt: ministryInvitation.expiresAt,
        status: ministryInvitation.status,
        acceptedAt: ministryInvitation.acceptedAt,
        declinedAt: ministryInvitation.declinedAt,
        canceledAt: ministryInvitation.canceledAt,
        canceledById: ministryInvitation.canceledById,
        cancelReason: ministryInvitation.cancelReason,
      })
      .from(ministryInvitation)
      .innerJoin(ministry, eq(ministry.id, ministryInvitation.ministryId))
      .innerJoin(inviter, eq(inviter.id, ministryInvitation.inviterId))
      .leftJoin(invitee, eq(invitee.id, ministryInvitation.inviteeUserId))
      .leftJoin(
        churchInvitation,
        eq(churchInvitation.id, ministryInvitation.churchInvitationId),
      )
      .where(
        and(
          eq(ministryInvitation.churchId, churchId),
          // One offer by id reads in any status, accepted included.
          id
            ? eq(ministryInvitation.id, id)
            : matchesStatus({
                statuses: filters.status,
                status: sql`${ministryInvitation.status}`,
                expiresAt: sql`${ministryInvitation.expiresAt}`,
                now,
                // Outstanding offers die with their Ministry; its history stays readable.
                outstanding: isNull(ministry.deletedAt),
              }),
          ministryIds
            ? inArray(ministryInvitation.ministryId, ministryIds)
            : undefined,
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
          afterCursor({
            kind: 'ministry',
            position,
            createdAt: ministryInvitation.createdAt,
            id: ministryInvitation.id,
          }),
        ),
      )
      .orderBy(desc(ministryInvitation.createdAt), desc(ministryInvitation.id))
      .limit(limit);

    return rows.map((row) => ({
      kind: 'ministry' as const,
      id: row.id,
      churchInvitationId: row.churchInvitationId ?? undefined,
      ministryId: row.ministryId,
      ministryName: row.ministryName,
      email: row.inviteeEmail ?? row.churchEmail ?? '',
      churchAccessLevel:
        row.churchRole === 'admin' ? ('admin' as const) : undefined,
      parentPending:
        row.churchStatus === null || row.churchStatus === 'pending',
      ministryAccessLevel: row.ministryAccessLevel,
      invitedBy: { id: row.inviterId, name: row.inviterName },
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      status: row.status,
      closureFacts: {
        status: row.status,
        at:
          (row.status === 'accepted' && row.acceptedAt) ||
          (row.status === 'rejected' && row.declinedAt) ||
          (row.status === 'canceled' && row.canceledAt) ||
          undefined,
        ...(row.status === 'canceled'
          ? {
              actorId: row.canceledById ?? undefined,
              reason: row.cancelReason ?? undefined,
            }
          : {}),
      } satisfies ClosureFacts,
    }));
  }

  private async adminChurchGrants({
    churchId,
    limit,
    position,
    filters,
    now,
    id,
  }: KindQueryInput) {
    const rows = await getClient({ db: this.db })
      .select({
        id: churchInvitation.id,
        email: churchInvitation.email,
        inviterId: inviter.id,
        inviterName: inviter.name,
        createdAt: churchInvitation.createdAt,
        expiresAt: churchInvitation.expiresAt,
        status: churchInvitation.status,
        acceptedAt: churchInvitation.acceptedAt,
        acceptedById: churchInvitation.acceptedById,
        declinedAt: churchInvitation.declinedAt,
        declinedById: churchInvitation.declinedById,
        canceledAt: churchInvitation.canceledAt,
        canceledById: churchInvitation.canceledById,
        cancelReason: churchInvitation.cancelReason,
      })
      .from(churchInvitation)
      .innerJoin(inviter, eq(inviter.id, churchInvitation.inviterId))
      .where(
        and(
          eq(churchInvitation.organizationId, churchId),
          id
            ? eq(churchInvitation.id, id)
            : matchesStatus({
                statuses: filters.status,
                status: sql`${churchInvitation.status}`,
                expiresAt: sql`${churchInvitation.expiresAt}`,
                now,
              }),
          eq(churchInvitation.role, 'admin'),
          filters.email
            ? ilike(
                churchInvitation.email,
                containsPattern({ value: filters.email }),
              )
            : undefined,
          afterCursor({
            kind: 'church',
            position,
            createdAt: churchInvitation.createdAt,
            id: churchInvitation.id,
          }),
        ),
      )
      .orderBy(
        desc(churchInvitation.createdAt),
        sql`${churchInvitation.id} COLLATE "C" DESC`,
      )
      .limit(limit);

    return rows.map((row) => ({
      kind: 'church' as const,
      id: row.id,
      churchInvitationId: row.id,
      ministryId: undefined,
      ministryName: undefined,
      email: row.email,
      churchAccessLevel: 'admin' as const,
      parentPending: true,
      ministryAccessLevel: undefined,
      invitedBy: { id: row.inviterId, name: row.inviterName },
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      status: row.status as ChurchStatus,
      closureFacts: {
        status: row.status as ChurchStatus,
        ...(row.status === 'accepted'
          ? {
              at: row.acceptedAt ?? undefined,
              actorId: row.acceptedById ?? undefined,
            }
          : row.status === 'rejected'
            ? {
                at: row.declinedAt ?? undefined,
                actorId: row.declinedById ?? undefined,
              }
            : row.status === 'canceled'
              ? {
                  at: row.canceledAt ?? undefined,
                  actorId: row.canceledById ?? undefined,
                  reason: row.cancelReason ?? undefined,
                }
              : {}),
      } satisfies ClosureFacts,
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
