import { invitation, outboxMessage } from '@church/db';
import { addMinutes, type Instant, toDate } from '@lunalabs/time';
import type { SeedWriter } from '../recipe';
import { deriveSeedId } from './derived-id';

/** How a closed offer ended; absent while it is still stored pending. */
export type SeededInvitationClosure =
  | { state: 'revoked'; at: Date; byId: string }
  /** The public, pre-login decline: a time and no actor. */
  | { state: 'declined'; at: Date }
  /** Redeemed by the invitee, who joined the Church through it. */
  | { state: 'accepted'; at: Date; byId: string };

export interface BuildChurchInvitationInput {
  db: SeedWriter;
  id: string;
  churchId: string;
  email: string;
  accessLevel: 'member' | 'admin';
  inviterId: string;
  createdAt: Date;
  expiresAt: Date;
  closure?: SeededInvitationClosure;
}

/**
 * Direct-state builder, exceptional-fixture purpose: a Church Invitation as
 * minting, then a revoke, a public decline or an accept, leaves it. Minting needs a
 * signed-in caller and the wall clock; the seed dates offers from its anchor.
 */
export async function buildChurchInvitation({
  db,
  id,
  churchId,
  email,
  accessLevel,
  inviterId,
  createdAt,
  expiresAt,
  closure,
}: BuildChurchInvitationInput): Promise<void> {
  await db.insert(invitation).values({
    id,
    organizationId: churchId,
    email,
    betterAuthRole: 'member',
    offeredAccessRole: accessLevel === 'admin' ? 'admin' : null,
    status: seededInvitationStatus({ closure }),
    inviterId,
    createdAt,
    expiresAt,
    ...closureColumns({ closure }),
  });
}

const CLOSED_STATUS = {
  open: 'pending',
  revoked: 'canceled',
  declined: 'rejected',
  accepted: 'accepted',
} as const;

interface ClosureColumnsInput {
  closure?: SeededInvitationClosure;
}

/** The closing facts both halves of an offer record, as revoke and decline set them. */
export function closureColumns({ closure }: ClosureColumnsInput) {
  if (closure?.state === 'revoked') {
    return {
      canceledAt: closure.at,
      canceledById: closure.byId,
      cancelReason: 'manual' as const,
    };
  }
  if (closure?.state === 'declined') return { declinedAt: closure.at };
  if (closure?.state === 'accepted') {
    return { acceptedAt: closure.at, acceptedById: closure.byId };
  }
  return {};
}

/** The stored status of an offer half; expiry is read lazily, never stored. */
export function seededInvitationStatus({
  closure,
}: ClosureColumnsInput): 'pending' | 'canceled' | 'rejected' | 'accepted' {
  return CLOSED_STATUS[closure?.state ?? 'open'];
}

export interface BuildSentInvitationEmailInput {
  db: SeedWriter;
  churchId: string;
  churchInvitationId: string;
  /** Set for a paired offer's `invitation.chained` email. */
  ministryInvitationId?: string;
  /** When the offer was minted; the worker sends it a minute later. */
  queuedAt: Instant;
}

/**
 * Direct-state builder: the outbox row the worker leaves once an offer's
 * email went out, so the invitation page reports it sent. Sent rows are never
 * rendered again, so the payload carries only the subject, as old rows do.
 */
export async function buildSentInvitationEmail({
  db,
  churchId,
  churchInvitationId,
  ministryInvitationId,
  queuedAt,
}: BuildSentInvitationEmailInput): Promise<void> {
  const subjectId = ministryInvitationId ?? churchInvitationId;
  const queued = toDate({ instant: queuedAt });
  const sentAt = toDate({
    instant: addMinutes({ instant: queuedAt, minutes: 1 }),
  });
  await db.insert(outboxMessage).values({
    id: deriveSeedId({ kind: 'invitation-email', parentIds: [subjectId] }),
    churchId,
    ...(ministryInvitationId
      ? {
          kind: 'invitation.chained' as const,
          payload: { ministryInvitationId, churchInvitationId },
        }
      : {
          kind: 'invitation.church-bootstrap' as const,
          payload: { churchInvitationId },
        }),
    status: 'sent',
    attempts: 1,
    scheduledFor: queued,
    correlationId: deriveSeedId({
      kind: 'invitation-email-correlation',
      parentIds: [subjectId],
    }),
    sentAt,
    createdAt: queued,
    updatedAt: sentAt,
  });
}
