import type {
  EmailContent,
  EmailCredit,
  EmailIdentity,
} from '@/modules/core/domain/contracts/infrastructure/email-layout';
import type {
  AccountDeletedEmail,
  ChainedInvitationEmail,
  ChurchBootstrapInvitationEmail,
  ChurchOfferMinistryFacts,
  EmailLocale,
  EmailPayload,
  MinistryAddedEmail,
  MinistryInvitationEmail,
  MinistryLeaderLevelChangedEmail,
  MinistryRemovedEmail,
  OwnershipTransferCancelledEmail,
  OwnershipTransferCompletedEmail,
  OwnershipTransferStartedEmail,
  PasswordResetEmail,
  TransferDigestEmail,
  VerificationCodeEmail,
} from '@/modules/core/domain/contracts/infrastructure/email-sender';

export interface EmailTemplateInput<P extends EmailPayload> {
  payload: P;
  locale: EmailLocale;
  /** Display name for app-branded kinds; injected from composition. */
  appName: string;
}

/** One kind's wording; the shared layout adds the markup, sender and identity. */
export interface EmailTemplate<P extends EmailPayload> {
  content(input: EmailTemplateInput<P>): EmailContent;
}

/** The payload of kind `K`, also when one payload type covers several kinds. */
export type EmailPayloadOfKind<
  P extends EmailPayload,
  K extends string,
> = P extends { kind: infer PayloadKind }
  ? K extends PayloadKind
    ? P
    : never
  : never;

/** One Module's templates, typed against its own kinds: a missing one fails typecheck. */
export type EmailTemplates<P extends EmailPayload> = {
  [K in P['kind']]: EmailTemplate<EmailPayloadOfKind<P, K>>;
};

/** A Module's template list as the preparer reads it: by kind. */
export type ModuleEmailTemplates = Readonly<
  Partial<Record<string, EmailTemplate<EmailPayload>>>
>;

export interface PrepareEmailFromInput<P extends EmailPayload = EmailPayload> {
  payload: P;
  /** Every Module's template list; a kind none of them has is refused. */
  templates: readonly ModuleEmailTemplates[];
  from: string;
  locale?: EmailLocale;
  /** Display name for app-branded kinds; injected from composition. */
  appName: string;
  platform?: PlatformBranding;
}

/** Platform assets the layout needs; both are absolute URLs. */
export interface PlatformBranding {
  logoUrl?: string;
  /** Where the "Enviado com {appName}" credit links; plain text when unset. */
  siteUrl?: string;
}

export interface PrepareLayoutEmailInput {
  payload: EmailPayload;
  locale: EmailLocale;
  /** The composed sender (see `emailSender`). */
  from: string;
  content: EmailContent;
  identity: EmailIdentity;
  credit?: EmailCredit;
}

export interface VerificationCodeContentInput {
  payload: VerificationCodeEmail;
  locale: EmailLocale;
}

export interface MinistryAddedContentInput {
  payload: MinistryAddedEmail;
  locale: EmailLocale;
}

export interface MinistryRemovedContentInput {
  payload: MinistryRemovedEmail;
  locale: EmailLocale;
}

export interface MinistryLeaderLevelChangedContentInput {
  payload: MinistryLeaderLevelChangedEmail;
  locale: EmailLocale;
}

export interface PasswordResetContentInput {
  payload: PasswordResetEmail;
  locale: EmailLocale;
  appName: string;
}

export interface AccountDeletedContentInput {
  payload: AccountDeletedEmail;
  locale: EmailLocale;
  appName: string;
}

export interface InvitationContentInput {
  payload: ChainedInvitationEmail | ChurchBootstrapInvitationEmail;
  locale: EmailLocale;
}

export interface WithChurchPlaceInput {
  content: EmailContent;
  payload: { churchName: string; churchLocality?: string };
  locale: EmailLocale;
}

export interface MinistryInvitationContentInput {
  payload: MinistryInvitationEmail;
  locale: EmailLocale;
}

export interface MinistryOfferContentInput {
  offer: ChainedInvitationEmail | MinistryInvitationEmail;
  locale: EmailLocale;
}

export interface MinistryOfferLinesInput {
  offer: ChurchOfferMinistryFacts & { churchName: string };
  locale: EmailLocale;
}

export interface SenderNameInput {
  offer: Pick<ChurchOfferMinistryFacts, 'inviterName'>;
  locale: EmailLocale;
}

export interface GreetingInput {
  recipientFirstName: string;
  locale: EmailLocale;
}

export interface OwnershipTransferStartedContentInput {
  payload: OwnershipTransferStartedEmail;
  locale: EmailLocale;
}

export interface OwnershipTransferCompletedContentInput {
  payload: OwnershipTransferCompletedEmail;
  locale: EmailLocale;
}

export interface OwnershipTransferCancelledContentInput {
  payload: OwnershipTransferCancelledEmail;
  locale: EmailLocale;
}

export interface OwnershipActionInput {
  payload: Pick<
    OwnershipTransferStartedEmail,
    'receiverMemberId' | 'actionUrl'
  >;
  locale: EmailLocale;
}

export interface TransferDigestContentInput {
  payload: TransferDigestEmail;
  locale: EmailLocale;
}
