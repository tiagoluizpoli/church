import type {
  DeliverableEmail,
  DeliverEmailInput,
  EmailRequest,
  EmailTransport,
  SendEmailResult,
} from '@lunalabs/email';
import type { Instant } from '@lunalabs/time';
import type { MinistryAccessLevel } from '../../entities/ministry-membership';
import type {
  OwnershipTransferCancelledEmailFacts,
  OwnershipTransferEmailFacts,
  TransferDigestDeliveryFacts,
} from '../../notification-kinds';
import type { NamedPerson } from '../../services/notifications/named-people.types';
import type {
  ModuleEmailTemplates,
  PlatformBranding,
} from '@/modules/core/domain/contracts/infrastructure/email-templates';

/**
 * Typed per-kind email payloads for invitation delivery (issue #56) and
 * Volunteer Transfer notifications (issue #60).
 *
 * `redemptionUrl` is the one place an absolute URL exists in this feature
 * (spec §6.2): the caller composes it from transport configuration plus the
 * invitation's relative redemption path before calling `send` — it is never
 * persisted and never appears in an API response.
 */

/** T1: a Ministry invitation paired with a Church invitation; names who sent it. */
export interface ChainedInvitationEmail {
  kind: 'invitation.chained';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  /** The Main Address's "bairro, city/UF", frozen when queued; absent without an address. */
  churchLocality?: string;
  ministryName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
  /** Null once the sender deleted their account (spec #1545). */
  inviterName: string | null;
  expiresAt: Instant;
  /** The Church Timezone `expiresAt` is read in. */
  churchTimezone: string;
  redemptionUrl: string;
}

/** N1: a Ministry invitation to an existing Church Member, in T1's inviter-led wording. */
export interface MinistryInvitationEmail {
  kind: 'invitation.ministry';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  /** The Main Address's "bairro, city/UF", frozen when queued; absent without an address. */
  churchLocality?: string;
  recipientFirstName: string;
  /** Null once the sender deleted their account (spec #1545). */
  inviterName: string | null;
  ministryName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
  expiresAt: Instant;
  /** The Church Timezone `expiresAt` is read in. */
  churchTimezone: string;
  redemptionUrl: string;
}

/** A policy-derived length of time, translated at render time. */
export type EmailDuration =
  | { minutes: number }
  | { hours: number }
  | { days: number };

/** A Transactional recipient known only by address (no Church Membership). */
export interface AddressRecipient {
  email: string;
}

export interface VerificationCodeEmail {
  kind: 'invitation.verification-code';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  code: string;
  /** How long the code stays valid, from the same policy that enforces it. */
  codeLifetime: EmailDuration;
}

/**
 * App-branded and church-less: sent to an address, never a Church Member.
 * The caller (Spec 11) supplies the absolute reset URL and the lifetime from
 * the policy that enforces the link.
 */
export interface PasswordResetEmail {
  kind: 'auth.password-reset';
  to: string;
  resetUrl: string;
  linkLifetime: EmailDuration;
}

/**
 * The last email of an Account deletion, sent directly after the commit as
 * the password reset is, so the address is stored nowhere (spec #1545).
 */
export interface AccountDeletedEmail {
  kind: 'auth.account-deleted';
  to: string;
  /** Where a person writes about their data. */
  privacyEmail: string;
}

/** A pending Ministry half retained by an admin Church offer, as its T1 names it. */
export interface ChurchOfferMinistryFacts {
  ministryName: string;
  ministryAccessLevel: MinistryAccessLevel;
  roleNames: string[];
  /** Null once the sender deleted their account (spec #1545). */
  inviterName: string | null;
}

/** T1 for an admin Church offer; an upgraded pair also lists its pending Ministry halves. */
export interface ChurchBootstrapInvitationEmail {
  kind: 'invitation.church-bootstrap';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  /** The Main Address's "bairro, city/UF", frozen when queued; absent without an address. */
  churchLocality?: string;
  expiresAt: Instant;
  /** The Church Timezone `expiresAt` is read in. */
  churchTimezone: string;
  redemptionUrl: string;
  ministryOffers?: ChurchOfferMinistryFacts[];
}

/**
 * One digest per affected Ministry, addressed to every active leader —
 * `to` is a list because a Ministry may have more than one. Never names the
 * destination Church (spec §8.8): disclosing where the Volunteer went is not
 * required to re-schedule, and the move is one the former Church cannot veto.
 */
export interface TransferMinistryDigestEmail
  extends TransferDigestDeliveryFacts {
  kind: 'transfer.ministry-digest';
  to: string[];
}

/**
 * Escalation to every ChurchAdmin when the departure left the Ministry with
 * no active leader to reach — same content as the digest, plus the no-leader
 * explanation.
 */
export interface TransferLeaderlessMinistryEmail
  extends TransferDigestDeliveryFacts {
  kind: 'transfer.leaderless-ministry';
  to: string[];
}

export type TransferDigestEmail =
  | TransferMinistryDigestEmail
  | TransferLeaderlessMinistryEmail;

/** A ChurchAdmin or leader added the recipient to a Ministry. */
export interface MinistryAddedEmail {
  kind: 'ministry.added';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  actorName: string;
  ministryAccessLevel: MinistryAccessLevel;
  /** By name; named only at `volunteer` level. */
  roleNames: string[];
  /** Checks the add opened, one line each; empty when none. */
  openChecks: { cycleName: string }[];
  /** Published Schedules of unended Cycles, one line each; empty when none. */
  publishedSchedules: { cycleName: string }[];
  /** Início. */
  actionUrl: string;
}

/** A ChurchAdmin or leader removed the recipient from a Ministry. */
export interface MinistryRemovedEmail {
  kind: 'ministry.removed';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  actorName: string;
  message?: string;
  /** Início. */
  actionUrl: string;
}

/** A ChurchAdmin made the recipient a Ministry leader or a volunteer. */
export interface MinistryLeaderLevelChangedEmail {
  kind: 'ministry.leader-level-changed';
  to: string;
  churchName: string;
  /** Absolute URL; null when the Church has no logo. */
  churchLogoUrl: string | null;
  /** `#rrggbb`; null means the app's default brand colour. */
  churchAccent: string | null;
  recipientFirstName: string;
  ministryName: string;
  /** The new level. */
  ministryAccessLevel: MinistryAccessLevel;
  /** A new leader's work was only the people as the level changed. */
  peopleOnly?: boolean;
  /** Início. */
  actionUrl: string;
}

/**
 * The Owner who asked for an Ownership Transfer, told it started: who, when,
 * how to cancel, and to change the password if it was not them. Only ever to
 * that Owner, never to whoever owns the Church now.
 */
export interface OwnershipTransferStartedEmail
  extends OwnershipTransferEmailFacts {
  kind: 'ownership-transfer.started';
  to: string[];
  recipientFirstName: string;
}

/** The same Owner, told it took effect: they are an Administrador now. */
export interface OwnershipTransferCompletedEmail
  extends OwnershipTransferEmailFacts {
  kind: 'ownership-transfer.completed';
  to: string[];
  recipientFirstName: string;
}

/** The same Owner, told it was cancelled and why, whoever cancelled it. */
export interface OwnershipTransferCancelledEmail
  extends OwnershipTransferCancelledEmailFacts {
  kind: 'ownership-transfer.cancelled';
  to: string[];
  recipientFirstName: string;
}

/**
 * What every Module's email payload carries; each Module narrows `kind` to its
 * own kinds. The Church identity is absent only on app-branded, church-less kinds.
 */
export interface EmailPayload {
  kind: string;
  to: string | string[];
  churchName?: string;
  churchLogoUrl?: string | null;
  churchAccent?: string | null;
}

/** A payload sent in a Church's name. */
export interface ChurchEmailPayload extends EmailPayload {
  churchName: string;
}

export type CoreEmailPayload =
  | MinistryAddedEmail
  | MinistryRemovedEmail
  | MinistryLeaderLevelChangedEmail
  | ChainedInvitationEmail
  | MinistryInvitationEmail
  | VerificationCodeEmail
  | PasswordResetEmail
  | AccountDeletedEmail
  | ChurchBootstrapInvitationEmail
  | TransferMinistryDigestEmail
  | TransferLeaderlessMinistryEmail
  | OwnershipTransferStartedEmail
  | OwnershipTransferCompletedEmail
  | OwnershipTransferCancelledEmail;

export type EmailLocale = 'en' | 'pt-BR';

/**
 * A rendered email, fixed once before its first external attempt. Every field
 * is JSON-safe so the outbox can persist it and replay it unchanged — retries
 * never re-render from mutable facts (names, locale, sender, recipient).
 * `payload` is the facts it was rendered from, kept for capture assertions.
 */
export interface PreparedEmail extends DeliverableEmail {
  payload: EmailPayload;
  locale: EmailLocale;
  request: EmailRequest;
  /**
   * Who the email names and where, known only once prepared: written to the
   * message's record, never stored with the email (spec #1545, section 8).
   */
  namedPeople?: NamedPerson[];
}

export interface PrepareEmailInput {
  payload: EmailPayload;
  /** The recipient's language. */
  locale?: EmailLocale;
}

export interface SendEmailInput {
  payload: EmailPayload;
  /** Resolved by the caller through `recipientLocale`. */
  locale: EmailLocale;
}

/** Renders a payload into the exact request a transport will send. */
export interface EmailPreparer {
  prepare(input: PrepareEmailInput): PreparedEmail;
}

/**
 * Both halves behind one adapter. `send` prepares and delivers in one step for
 * direct Transactional callers that have no outbox row to key on.
 */
export interface EmailSender
  extends EmailPreparer,
    EmailTransport<PreparedEmail> {
  send(input: SendEmailInput): Promise<SendEmailResult>;
}

/** Renders with the given sender address and the app's branding. */
export interface TemplateEmailPreparerOptions {
  from: string;
  appName: string;
  platform?: PlatformBranding;
  /** Every Module's template list, given by the composition root. */
  templates: readonly ModuleEmailTemplates[];
}

export interface PreparingEmailSenderInput {
  preparer: EmailPreparer;
  transport: EmailTransport<PreparedEmail>;
}

/** What the outbox and the capture transport deliver. */
export type PreparedEmailDelivery = DeliverEmailInput<PreparedEmail>;

export interface CaptureEmailSenderOptions {
  appName: string;
  platform?: PlatformBranding;
  templates: readonly ModuleEmailTemplates[];
}

export interface PasswordResetMailInput {
  user: { email: string };
  token: string;
}
