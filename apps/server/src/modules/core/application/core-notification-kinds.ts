import type { AppConfig } from '@church/app-config';
import { NotFoundError } from '@lunalabs/building-blocks';
import { fromDate } from '@lunalabs/time';
import { MinistryId } from '../domain/branded-ids/ministry-id';
import { UserId } from '../domain/branded-ids/user-id';
import type { ChurchRecipient } from '../domain/contracts/application/church-notifications';
import type {
  ActorNameOfInput,
  CoreKindFactsInput,
  CoreNotificationKindsDependencies,
  ICoreNotificationKinds,
  LoadOwnershipTransferFactsInput,
  LoadPendingInvitationFactsInput,
  LoadTransferDigestFactsInput,
  LocaleForInput,
  OwnershipTransferFacts,
  OwnershipTransferNoticeFactsInput,
  PendingInvitation,
  PreparedInput,
  SenderName,
  SenderNameOfInput,
  TransferDigestEmailInput,
} from '../domain/contracts/application/core-notification-kinds';
import type {
  EmailMessageHandler,
  NotificationKindHandler,
  PreparedMessageEmail,
} from '../domain/contracts/application/notification-kind-registry';
import type { ChurchRepository } from '../domain/contracts/infrastructure/church.repository';
import type {
  ChainedInvitationEmail,
  ChurchBootstrapInvitationEmail,
  EmailLocale,
  EmailPayload,
  EmailPreparer,
} from '../domain/contracts/infrastructure/email-sender';
import type { MinistryRepository } from '../domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '../domain/contracts/infrastructure/ministry-invitation.repository';
import type { MinistryMembershipRepository } from '../domain/contracts/infrastructure/ministry-membership.repository';
import type {
  ChainedInvitationOutboxMessage,
  ChurchBootstrapOutboxMessage,
  OutboxMessage,
} from '../domain/contracts/infrastructure/outbox.repository';
import type { OwnershipTransferRepository } from '../domain/contracts/infrastructure/ownership-transfer.repository';
import type { RoleRepository } from '../domain/contracts/infrastructure/role.repository';
import type { VolunteerTransferRepository } from '../domain/contracts/infrastructure/volunteer-transfer.repository';
import {
  type CoreNotificationRequestDataOf,
  coreNotificationDeliveryFactsSchemas,
  coreNotificationRequestDataSchemas,
  type MinistryAddedDeliveryFacts,
  type MinistryInvitationDeliveryFacts,
  type MinistryLeaderLevelChangedDeliveryFacts,
  type MinistryRemovedDeliveryFacts,
  ministryAddedNotificationDataSchema,
  ministryInvitationNotificationDataSchema,
  ministryLeaderLevelChangedNotificationDataSchema,
  ministryRemovedNotificationDataSchema,
  type OwnershipTransferCancelledEmailFacts,
  type OwnershipTransferCancelledNoticeFacts,
  type OwnershipTransferEmailFacts,
  type OwnershipTransferNoticeFacts,
  ownershipTransferCancelledNotificationDataSchema,
  ownershipTransferNotificationDataSchema,
  type ResolvedDeliveryFacts,
  type TransferDigestDeliveryFacts,
} from '../domain/notification-kinds';
import { redemptionPathFor } from '../domain/services/invitations/ministry-invitation-redemption-path';
import { namedListEntries } from '../domain/services/notifications/named-people';
import { recipientLocale } from '../domain/services/notifications/recipient-locale';
import { webLink } from '../domain/services/notifications/web-link';
import {
  loadedWithQueuedIdentity,
  withQueuedIdentity,
} from './queued-church-identity';

/**
 * Core's notification kinds and invitation emails (spec #1537): what each
 * reads at delivery, and its email and inbox wording. The drainer only looks
 * them up.
 */
export class CoreNotificationKinds implements ICoreNotificationKinds {
  private readonly invitationRepository: MinistryInvitationRepository;
  private readonly churchRepository: ChurchRepository;
  private readonly ministryRepository: MinistryRepository;
  private readonly roleRepository: RoleRepository;
  private readonly membershipRepository: MinistryMembershipRepository;
  private readonly volunteerTransferRepository: VolunteerTransferRepository;
  private readonly ownershipTransferRepository: OwnershipTransferRepository;
  private readonly emailPreparer: EmailPreparer;
  private readonly webBaseUrl: string;
  private readonly deletedName: string;
  private readonly defaultLocale: AppConfig['defaultLocale'];

  constructor({
    config,
    invitationRepository,
    churchRepository,
    ministryRepository,
    roleRepository,
    membershipRepository,
    volunteerTransferRepository,
    ownershipTransferRepository,
    emailPreparer,
    webBaseUrl,
    deletedName,
  }: CoreNotificationKindsDependencies) {
    this.invitationRepository = invitationRepository;
    this.churchRepository = churchRepository;
    this.ministryRepository = ministryRepository;
    this.roleRepository = roleRepository;
    this.membershipRepository = membershipRepository;
    this.volunteerTransferRepository = volunteerTransferRepository;
    this.ownershipTransferRepository = ownershipTransferRepository;
    this.emailPreparer = emailPreparer;
    this.webBaseUrl = webBaseUrl;
    this.deletedName = deletedName;
    this.defaultLocale = config.defaultLocale;
  }

  notificationKinds(): NotificationKindHandler<ChurchRecipient>[] {
    const ministryInvitation: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ministry_invitation'>,
      MinistryInvitationDeliveryFacts
    > = {
      kind: 'ministry_invitation',
      dataSchema: coreNotificationRequestDataSchemas.ministry_invitation,
      factsSchema: coreNotificationDeliveryFactsSchemas.ministry_invitation,
      loadFacts: async ({ to, data }) => {
        const resolved = await this.loadPendingInvitationFacts({
          churchId: to.churchId,
          ministryInvitationId: data.ministryInvitationId,
          churchLocality: data.churchLocality,
        });
        if (resolved) return withQueuedIdentity({ resolved, data });
        const stillPending = await this.invitationRepository.findById({
          churchId: to.churchId,
          ministryInvitationId: data.ministryInvitationId,
        });
        return {
          status: 'refused',
          reason:
            stillPending?.status === 'pending'
              ? 'Invitation inviter could not be resolved'
              : 'Invitation is no longer pending',
        };
      },
      email: ({ data, address }) => ({
        kind: 'invitation.ministry',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        churchLocality: data.churchLocality,
        recipientFirstName: address.firstName,
        inviterName: data.inviterName,
        ministryName: data.ministryName,
        ministryAccessLevel: data.ministryAccessLevel,
        roleNames: data.roleNames,
        expiresAt: data.expiresAt,
        churchTimezone: data.churchTimezone,
        redemptionUrl: data.redemptionUrl,
      }),
      inbox: ({ data }) => ({
        kind: 'ministry_invitation',
        data: ministryInvitationNotificationDataSchema.parse(data),
      }),
      needsAction: async ({ owner, notices }) => {
        const invitationIds = notices.map(
          ({ payload }) =>
            ministryInvitationNotificationDataSchema.parse(payload.data)
              .ministryInvitationId,
        );
        const open = await this.invitationRepository.listOpenIds({
          churchId: owner.churchId,
          ministryInvitationIds: invitationIds,
        });
        return invitationIds.map((id) => open.includes(id));
      },
    };

    const ministryAdded: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ministry_added'>,
      MinistryAddedDeliveryFacts
    > = {
      kind: 'ministry_added',
      dataSchema: coreNotificationRequestDataSchemas.ministry_added,
      factsSchema: coreNotificationDeliveryFactsSchemas.ministry_added,
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.loadMinistryAddedFacts({
            churchId: to.churchId,
            data,
          }),
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'ministry.added',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        actorName: data.actorName,
        ministryAccessLevel: data.ministryAccessLevel,
        roleNames: data.roleNames,
        openChecks: data.openChecks ?? [],
        publishedSchedules: data.publishedSchedules ?? [],
        actionUrl: data.actionUrl,
      }),
      inbox: ({ data }) => ({
        kind: 'ministry_added',
        data: ministryAddedNotificationDataSchema.parse(data),
      }),
    };

    const ministryRemoved: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ministry_removed'>,
      MinistryRemovedDeliveryFacts
    > = {
      kind: 'ministry_removed',
      dataSchema: coreNotificationRequestDataSchemas.ministry_removed,
      factsSchema: coreNotificationDeliveryFactsSchemas.ministry_removed,
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.loadMinistryRemovedFacts({
            churchId: to.churchId,
            data,
          }),
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'ministry.removed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        actorName: data.actorName,
        message: data.message,
        actionUrl: data.actionUrl,
      }),
      inbox: ({ data }) => ({
        kind: 'ministry_removed',
        data: ministryRemovedNotificationDataSchema.parse(data),
      }),
    };

    const ministryLeaderLevelChanged: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ministry_leader_level_changed'>,
      MinistryLeaderLevelChangedDeliveryFacts
    > = {
      kind: 'ministry_leader_level_changed',
      dataSchema:
        coreNotificationRequestDataSchemas.ministry_leader_level_changed,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ministry_leader_level_changed,
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.loadMinistryLeaderLevelChangedFacts({
            churchId: to.churchId,
            data,
          }),
          data,
        }),
      email: ({ data, address }) => ({
        kind: 'ministry.leader-level-changed',
        to: address.email,
        churchName: data.churchName,
        churchLogoUrl: data.churchLogoUrl,
        churchAccent: data.churchAccent,
        recipientFirstName: address.firstName,
        ministryName: data.ministryName,
        ministryAccessLevel: data.ministryAccessLevel,
        peopleOnly: data.peopleOnly,
        actionUrl: data.actionUrl,
      }),
      inbox: ({ data }) => ({
        kind: 'ministry_leader_level_changed',
        data: ministryLeaderLevelChangedNotificationDataSchema.parse(data),
      }),
    };

    // Transfer kinds are email-only: no inbox template, so the inbox skips them.
    const transferMinistryDigest: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'transfer_ministry_digest'>,
      TransferDigestDeliveryFacts
    > = {
      kind: 'transfer_ministry_digest',
      dataSchema: coreNotificationRequestDataSchemas.transfer_ministry_digest,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.transfer_ministry_digest,
      loadFacts: async ({ to, data }) =>
        loadedWithQueuedIdentity({
          resolved: await this.loadTransferDigestFacts({ to, data }),
          data,
        }),
      email: ({ data, address }) =>
        transferDigestEmail({
          kind: 'transfer.ministry-digest',
          data,
          address,
        }),
    };

    const transferLeaderlessMinistry: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'transfer_leaderless_ministry'>,
      TransferDigestDeliveryFacts
    > = {
      ...transferMinistryDigest,
      kind: 'transfer_leaderless_ministry',
      dataSchema:
        coreNotificationRequestDataSchemas.transfer_leaderless_ministry,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.transfer_leaderless_ministry,
      email: ({ data, address }) =>
        transferDigestEmail({
          kind: 'transfer.leaderless-ministry',
          data,
          address,
        }),
    };

    // Ownership Transfer (#1544): a notice to each of its two people, inbox
    // only, and an email-only request to the Owner who asked.
    const ownershipTransferStarted: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_started'>,
      OwnershipTransferNoticeFacts
    > = {
      kind: 'ownership_transfer_started',
      dataSchema: coreNotificationRequestDataSchemas.ownership_transfer_started,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_started,
      loadFacts: async ({ to, data }) => {
        const facts = await this.loadOwnershipTransferFacts({
          churchId: to.churchId,
          ownershipTransferId: data.ownershipTransferId,
        });
        const resolved = noticeFacts({ facts, audience: data.audience });
        return loadedWithQueuedIdentity({ resolved, data });
      },
      inbox: ({ data }) => ({
        kind: 'ownership_transfer_started',
        data: ownershipTransferNotificationDataSchema.parse(data),
      }),
    };

    const ownershipTransferCompleted: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_completed'>,
      OwnershipTransferNoticeFacts
    > = {
      ...ownershipTransferStarted,
      kind: 'ownership_transfer_completed',
      dataSchema:
        coreNotificationRequestDataSchemas.ownership_transfer_completed,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_completed,
      inbox: ({ data }) => ({
        kind: 'ownership_transfer_completed',
        data: ownershipTransferNotificationDataSchema.parse(data),
      }),
    };

    const ownershipTransferCancelled: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_cancelled'>,
      OwnershipTransferCancelledNoticeFacts
    > = {
      kind: 'ownership_transfer_cancelled',
      dataSchema:
        coreNotificationRequestDataSchemas.ownership_transfer_cancelled,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_cancelled,
      loadFacts: async ({ to, data }) => {
        const facts = await this.loadOwnershipTransferFacts({
          churchId: to.churchId,
          ownershipTransferId: data.ownershipTransferId,
          actorId: data.actorId,
        });
        const { audience } = data;
        const resolved = cancelledNoticeFacts({ facts, audience });
        return loadedWithQueuedIdentity({ resolved, data });
      },
      inbox: ({ data }) => ({
        kind: 'ownership_transfer_cancelled',
        data: ownershipTransferCancelledNotificationDataSchema.parse(data),
      }),
    };

    const ownershipTransferStartedEmail: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_started_email'>,
      OwnershipTransferEmailFacts
    > = {
      kind: 'ownership_transfer_started_email',
      dataSchema:
        coreNotificationRequestDataSchemas.ownership_transfer_started_email,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_started_email,
      loadFacts: async ({ to, data }) => {
        const facts = await this.loadOwnershipTransferFacts({
          churchId: to.churchId,
          ownershipTransferId: data.ownershipTransferId,
        });
        const resolved = emailFacts(facts);
        return loadedWithQueuedIdentity({ resolved, data });
      },
      email: ({ data, address }) => ({
        kind: 'ownership-transfer.started',
        to: [address.email],
        recipientFirstName: address.firstName,
        ...data,
      }),
    };

    const ownershipTransferCompletedEmail: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_completed_email'>,
      OwnershipTransferEmailFacts
    > = {
      ...ownershipTransferStartedEmail,
      kind: 'ownership_transfer_completed_email',
      dataSchema:
        coreNotificationRequestDataSchemas.ownership_transfer_completed_email,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_completed_email,
      email: ({ data, address }) => ({
        kind: 'ownership-transfer.completed',
        to: [address.email],
        recipientFirstName: address.firstName,
        ...data,
      }),
    };

    const ownershipTransferCancelledEmail: NotificationKindHandler<
      ChurchRecipient,
      CoreNotificationRequestDataOf<'ownership_transfer_cancelled_email'>,
      OwnershipTransferCancelledEmailFacts
    > = {
      kind: 'ownership_transfer_cancelled_email',
      dataSchema:
        coreNotificationRequestDataSchemas.ownership_transfer_cancelled_email,
      factsSchema:
        coreNotificationDeliveryFactsSchemas.ownership_transfer_cancelled_email,
      loadFacts: async ({ to, data }) => {
        const facts = await this.loadOwnershipTransferFacts({
          churchId: to.churchId,
          ownershipTransferId: data.ownershipTransferId,
          actorId: data.actorId,
        });
        const resolved = cancelledEmailFacts(facts);
        return loadedWithQueuedIdentity({ resolved, data });
      },
      email: ({ data, address }) => ({
        kind: 'ownership-transfer.cancelled',
        to: [address.email],
        recipientFirstName: address.firstName,
        ...data,
      }),
    };

    return [
      ministryInvitation,
      ministryAdded,
      ministryRemoved,
      ministryLeaderLevelChanged,
      transferMinistryDigest,
      transferLeaderlessMinistry,
      ownershipTransferStarted,
      ownershipTransferCompleted,
      ownershipTransferCancelled,
      ownershipTransferStartedEmail,
      ownershipTransferCompletedEmail,
      ownershipTransferCancelledEmail,
    ] as NotificationKindHandler<ChurchRecipient>[];
  }

  emailMessageKinds(): EmailMessageHandler<OutboxMessage>[] {
    const chained: EmailMessageHandler<ChainedInvitationOutboxMessage> = {
      kind: 'invitation.chained',
      load: async ({ message }) => {
        const invitation = await this.invitationRepository.findById({
          churchId: message.scopeId,
          ministryInvitationId: message.payload.ministryInvitationId,
        });
        if (!invitation || invitation.status !== 'pending') {
          return {
            status: 'refused',
            reason: 'Invitation is no longer pending',
          };
        }
        return {
          status: 'ready',
          prepare: async () => {
            const [church, ministry, email, sender] = await Promise.all([
              this.churchRepository.getById({ id: message.scopeId }),
              this.ministryRepository.getById({
                churchId: message.scopeId,
                id: invitation.ministryId,
              }),
              this.invitationRepository.resolveRecipientEmail({
                ministryInvitation: invitation,
              }),
              this.senderNameOf({ inviterId: invitation.inviterId }),
            ]);
            const roles = await Promise.all(
              invitation.roleIds.map((roleId) =>
                this.roleRepository.getById({
                  churchId: message.scopeId,
                  id: roleId,
                }),
              ),
            );

            if (sender.status === 'unresolved') {
              // T1 names who invited, or says their account was deleted; a
              // linked account with no name leaves nothing correct to send.
              return {
                status: 'refused',
                reason: 'Invitation inviter could not be resolved',
              };
            }

            const payload: ChainedInvitationEmail = {
              kind: message.kind,
              to: email,
              churchName: church.name,
              churchLogoUrl: message.payload.churchLogoUrl,
              churchAccent: message.payload.churchAccent,
              churchLocality: message.payload.churchLocality,
              ministryName: ministry.name,
              ministryAccessLevel: invitation.ministryAccessLevel,
              roleNames: roles.map((role) => role.name),
              inviterName: sender.inviterName,
              expiresAt: invitation.expiresAt,
              churchTimezone: church.timezone,
              redemptionUrl: webLink({
                baseUrl: this.webBaseUrl,
                path: redemptionPathFor(invitation),
                churchId: null,
              }),
            };
            return this.prepared({ payload, email });
          },
        };
      },
    };

    /**
     * T1 for an admin Church offer. Only the admin invite enqueues this kind;
     * first-admin provisioning never does, so it stays print-only. An upgraded
     * pair names its pending Ministry halves in the same email.
     */
    const churchBootstrap: EmailMessageHandler<ChurchBootstrapOutboxMessage> = {
      kind: 'invitation.church-bootstrap',
      load: async ({ message }) => {
        const { scopeId: churchId } = message;
        const { churchInvitationId } = message.payload;
        const offer = await this.invitationRepository.findPendingChurchOffer({
          churchId,
          churchInvitationId,
        });
        if (!offer) {
          return {
            status: 'refused',
            reason: 'Invitation is no longer pending',
          };
        }
        return {
          status: 'ready',
          prepare: async () => {
            const [church, ...loaded] = await Promise.all([
              this.churchRepository.getById({ id: churchId }),
              ...offer.pendingMinistryInvitationIds.map(
                (ministryInvitationId) =>
                  this.loadPendingInvitation({
                    churchId,
                    ministryInvitationId,
                  }),
              ),
            ]);
            const pending = loaded.filter((half) => half !== null);
            const halves = loaded.map((half) => half?.facts ?? null);
            // A half that closed meanwhile, or whose linked inviter has no name, is
            // left out; the offer itself being pending is what makes this T1 worth
            // sending.
            const ministryOffers = halves.filter((half) => half !== null);
            if (ministryOffers.length !== halves.length) {
              console.warn(
                `[Outbox] church offer ${churchInvitationId} T1 omits ${halves.length - ministryOffers.length} unavailable Ministry half(s)`,
              );
            }

            const payload: ChurchBootstrapInvitationEmail = {
              kind: message.kind,
              to: offer.email,
              churchName: church.name,
              churchLogoUrl: message.payload.churchLogoUrl,
              churchAccent: message.payload.churchAccent,
              churchLocality: message.payload.churchLocality,
              expiresAt: fromDate({ date: offer.expiresAt }),
              churchTimezone: church.timezone,
              redemptionUrl: webLink({
                baseUrl: this.webBaseUrl,
                path: `/invitations/church/${churchInvitationId}`,
                churchId: null,
              }),
              ministryOffers: ministryOffers.map(
                ({
                  ministryName,
                  ministryAccessLevel,
                  roleNames,
                  inviterName,
                }) => ({
                  ministryName,
                  ministryAccessLevel,
                  roleNames,
                  inviterName,
                }),
              ),
            };
            return this.prepared({
              payload,
              email: offer.email,
              // Each entry's sender, by its place in the list: names can repeat
              // or change, so a deletion clears exactly their entries (W2).
              namedPeople: namedListEntries({
                listPath: 'ministryOffers',
                field: 'inviterName',
                userIds: pending.map(({ inviterId }) => inviterId),
              }),
            });
          },
        };
      },
    };

    return [chained, churchBootstrap] as EmailMessageHandler<OutboxMessage>[];
  }

  /** Renders a direct invitation email in its recipient's language. */
  private prepared({
    payload,
    email,
    namedPeople,
  }: PreparedInput): PreparedMessageEmail {
    const prepared = this.emailPreparer.prepare({
      payload,
      locale: this.localeFor({ email }),
    });
    return {
      status: 'prepared',
      email: namedPeople ? { ...prepared, namedPeople } : prepared,
    };
  }

  private localeFor({ email }: LocaleForInput): EmailLocale {
    return recipientLocale({
      recipient: { email },
      defaultLocale: this.defaultLocale,
    });
  }

  /** The invitation's display facts, read now; `null` once it is no longer
   * pending or its linked inviter has no name. A sender who deleted their
   * account reads as a null `inviterName` (spec #1545). */
  private async loadPendingInvitationFacts(
    input: LoadPendingInvitationFactsInput,
  ): Promise<ResolvedDeliveryFacts<MinistryInvitationDeliveryFacts> | null> {
    const pending = await this.loadPendingInvitation(input);
    return pending?.facts ?? null;
  }

  /** As `loadPendingInvitationFacts`, with who sent it. */
  private async loadPendingInvitation({
    churchId,
    ministryInvitationId,
    churchLocality,
  }: LoadPendingInvitationFactsInput): Promise<PendingInvitation | null> {
    const invitation = await this.invitationRepository.findById({
      churchId,
      ministryInvitationId,
    });
    if (!invitation || invitation.status !== 'pending') return null;
    const [church, ministry, roles, sender] = await Promise.all([
      this.churchRepository.getById({ id: churchId }),
      this.ministryRepository.getById({ churchId, id: invitation.ministryId }),
      Promise.all(
        invitation.roleIds.map((roleId) =>
          this.roleRepository.getById({ churchId, id: roleId }),
        ),
      ),
      this.senderNameOf({ inviterId: invitation.inviterId }),
    ]);
    // N1 names who invited, as T1 does; a nameless linked account is bad data.
    if (sender.status === 'unresolved') return null;
    const facts = {
      ministryInvitationId: invitation.id,
      ministryId: invitation.ministryId,
      ministryName: ministry.name,
      churchName: church.name,
      churchLocality,
      churchTimezone: church.timezone,
      inviterName: sender.inviterName,
      ministryAccessLevel: invitation.ministryAccessLevel,
      roleNames: roles.map((role) => role.name),
      expiresAt: invitation.expiresAt,
      redemptionUrl: webLink({
        baseUrl: this.webBaseUrl,
        path: redemptionPathFor(invitation),
        churchId: null,
      }),
    };
    return { inviterId: invitation.inviterId, facts };
  }

  /** Who sent an invitation; a null name once they deleted their account. */
  private async senderNameOf({
    inviterId,
  }: SenderNameOfInput): Promise<SenderName> {
    if (inviterId === null) return { status: 'resolved', inviterName: null };
    const inviterName = await this.churchRepository.findUserName({
      userId: inviterId,
    });
    return inviterName === null
      ? { status: 'unresolved' }
      : { status: 'resolved', inviterName };
  }

  /** The Ministry named now; `null` when it is gone. */
  private async loadMinistryLeaderLevelChangedFacts({
    churchId,
    data,
  }: CoreKindFactsInput<'ministry_leader_level_changed'>): Promise<ResolvedDeliveryFacts<MinistryLeaderLevelChangedDeliveryFacts> | null> {
    try {
      const [church, ministry] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
      ]);
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        ministryAccessLevel: data.ministryAccessLevel,
        peopleOnly: data.peopleOnly,
        churchName: church.name,
        actionUrl: webLink({
          baseUrl: this.webBaseUrl,
          path:
            data.ministryAccessLevel === 'leader'
              ? `/app/ministries/${ministry.id}`
              : '/app',
          churchId,
        }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /**
   * The Ministry, the adder and the membership's level and Roles, read now;
   * `null` when any is gone, so nothing is ever invented. The Scheduling
   * lists were worked out when the add committed and are only read back.
   */
  private async loadMinistryAddedFacts({
    churchId,
    data,
  }: CoreKindFactsInput<'ministry_added'>): Promise<ResolvedDeliveryFacts<MinistryAddedDeliveryFacts> | null> {
    try {
      const [church, ministry, actorName, standing] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
        this.actorNameOf({ actorId: data.actorId }),
        this.membershipRepository.findStanding({
          churchId,
          membershipId: data.membershipId,
        }),
      ]);
      if (actorName === null || !standing) return null;
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        actorName,
        ministryAccessLevel: standing.ministryAccessLevel,
        roleNames: standing.roleNames,
        // Resolved when the add committed; each is left out when empty.
        ...(data.openChecks && { openChecks: data.openChecks }),
        ...(data.publishedSchedules && {
          publishedSchedules: data.publishedSchedules,
        }),
        churchName: church.name,
        actionUrl: webLink({
          baseUrl: this.webBaseUrl,
          path: '/app',
          churchId,
        }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /** The Ministry and remover named now; `null` when either is gone. */
  private async loadMinistryRemovedFacts({
    churchId,
    data,
  }: CoreKindFactsInput<'ministry_removed'>): Promise<ResolvedDeliveryFacts<MinistryRemovedDeliveryFacts> | null> {
    try {
      const [church, ministry, actorName] = await Promise.all([
        this.churchRepository.getById({ id: churchId }),
        this.ministryRepository.getById({
          churchId,
          id: MinistryId.from(data.ministryId),
        }),
        this.actorNameOf({ actorId: data.actorId }),
      ]);
      if (actorName === null) return null;
      return {
        membershipId: data.membershipId,
        ministryId: ministry.id,
        ministryName: ministry.name,
        actorName,
        ...(data.message ? { message: data.message } : {}),
        churchName: church.name,
        actionUrl: webLink({
          baseUrl: this.webBaseUrl,
          path: '/app',
          churchId,
        }),
      };
    } catch (error) {
      if (error instanceof NotFoundError) return null;
      throw error;
    }
  }

  /**
   * The transfer as it is told now: both names, the receiver's Church
   * Membership and the Church's time; `null` for one that is gone.
   */
  private async loadOwnershipTransferFacts({
    churchId,
    ownershipTransferId,
    actorId,
  }: LoadOwnershipTransferFactsInput): Promise<OwnershipTransferFacts | null> {
    const [notice, church] = await Promise.all([
      this.ownershipTransferRepository.findNotice({
        churchId,
        transferId: ownershipTransferId,
      }),
      this.churchRepository.getById({ id: churchId }),
    ]);
    if (!notice) return null;
    const { receiverMemberId } = notice;
    const byAnother = actorId !== undefined && actorId !== notice.requestedById;
    const cancelledByName = byAnother
      ? await this.actorNameOf({ actorId })
      : null;
    const path = receiverMemberId
      ? `/app/people/${receiverMemberId}/access`
      : '/app/people';
    return {
      ownershipTransferId,
      requesterName: notice.requesterName ?? this.deletedName,
      receiverName: notice.receiverName ?? this.deletedName,
      receiverMemberId,
      effectiveAt: notice.effectiveAt,
      churchName: church.name,
      churchTimezone: church.timezone,
      cancelReason: notice.cancelReason,
      ...(cancelledByName !== null && { cancelledByName }),
      actionUrl: webLink({ baseUrl: this.webBaseUrl, path, churchId }),
    };
  }

  /**
   * Who did it, named now: the deleted-account label once their ID was
   * cleaned (spec #1545); `null` for an ID that no longer resolves.
   */
  private async actorNameOf({
    actorId,
  }: ActorNameOfInput): Promise<string | null> {
    if (actorId === null) return this.deletedName;
    return this.churchRepository.findUserName({ userId: UserId.from(actorId) });
  }

  /** Transfer facts are historical: the retired profile never changes, so
   * they always resolve; the withdrawn Assignments came with the notice. */
  private async loadTransferDigestFacts({
    to,
    data,
  }: LoadTransferDigestFactsInput): Promise<
    ResolvedDeliveryFacts<TransferDigestDeliveryFacts>
  > {
    const details = await this.volunteerTransferRepository.getDigestDetails({
      churchId: to.churchId,
      ministryId: data.ministryId,
      volunteerId: data.volunteerId,
      recipientUserId: to.userId,
    });
    return {
      churchName: details.churchName,
      churchTimezone: details.churchTimezone,
      recipientFirstName: firstNameOf(details.recipientName),
      ministryName: details.ministryName,
      volunteerName: details.volunteerName ?? this.deletedName,
      ...(data.accountDeleted && { accountDeleted: true as const }),
      // Saved by the transfer; only read back here.
      withdrawnAssignments: data.withdrawnAssignments,
      actionUrl: webLink({
        baseUrl: this.webBaseUrl,
        path: '/app/schedules',
        churchId: to.churchId,
      }),
    };
  }
}

/** What one of the two people's notice shows; `null` when the transfer is gone. */
function noticeFacts({
  facts,
  audience,
}: OwnershipTransferNoticeFactsInput): ResolvedDeliveryFacts<OwnershipTransferNoticeFacts> | null {
  if (!facts) return null;
  return {
    ownershipTransferId: facts.ownershipTransferId,
    audience,
    requesterName: facts.requesterName,
    receiverName: facts.receiverName,
    receiverMemberId: facts.receiverMemberId,
    effectiveAt: facts.effectiveAt,
    churchTimezone: facts.churchTimezone,
  };
}

/** As `noticeFacts`, with why it was cancelled; `null` for one never cancelled. */
function cancelledNoticeFacts({
  facts,
  audience,
}: OwnershipTransferNoticeFactsInput): ResolvedDeliveryFacts<OwnershipTransferCancelledNoticeFacts> | null {
  const notice = noticeFacts({ facts, audience });
  if (!notice || !facts?.cancelReason) return null;
  const { cancelReason, cancelledByName } = facts;
  return {
    ...notice,
    cancelReason,
    ...(cancelledByName !== undefined && { cancelledByName }),
  };
}

/** What the Owner's email shows; `null` when the transfer is gone. */
function emailFacts(
  facts: OwnershipTransferFacts | null,
): ResolvedDeliveryFacts<OwnershipTransferEmailFacts> | null {
  if (!facts) return null;
  const { cancelReason: _reason, cancelledByName: _by, ...shown } = facts;
  return shown;
}

/** As `emailFacts`, with why it was cancelled; `null` for one never cancelled. */
function cancelledEmailFacts(
  facts: OwnershipTransferFacts | null,
): ResolvedDeliveryFacts<OwnershipTransferCancelledEmailFacts> | null {
  const shown = emailFacts(facts);
  if (!shown || !facts?.cancelReason) return null;
  const { cancelReason, cancelledByName } = facts;
  return {
    ...shown,
    cancelReason,
    ...(cancelledByName !== undefined && { cancelledByName }),
  };
}

/** One private email per recipient: never a shared recipient list. */
function transferDigestEmail({
  kind,
  data,
  address,
}: TransferDigestEmailInput): EmailPayload {
  return { kind, to: [address.email], ...data };
}

/** The greeting's name: the first word of the User's display name. */
function firstNameOf(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
