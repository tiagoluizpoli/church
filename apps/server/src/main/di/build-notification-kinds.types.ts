import type { AppConfig } from '@church/app-config';
import type { BillingNotificationKindsDependencies } from '@/modules/billing/domain/contracts/application/billing-notification-kinds';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { ChurchRepository } from '@/modules/core/domain/contracts/infrastructure/church.repository';
import type { ChurchModuleRepository } from '@/modules/core/domain/contracts/infrastructure/church-module.repository';
import type { EmailPreparer } from '@/modules/core/domain/contracts/infrastructure/email-sender';
import type { MinistryRepository } from '@/modules/core/domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-invitation.repository';
import type { MinistryMembershipRepository } from '@/modules/core/domain/contracts/infrastructure/ministry-membership.repository';
import type { OwnershipTransferRepository } from '@/modules/core/domain/contracts/infrastructure/ownership-transfer.repository';
import type { RoleRepository } from '@/modules/core/domain/contracts/infrastructure/role.repository';
import type { VolunteerTransferRepository } from '@/modules/core/domain/contracts/infrastructure/volunteer-transfer.repository';
import type { ISchedulingNotificationFacts } from '@/modules/scheduling/domain/contracts/application/scheduling-notification-facts';

export interface BuildNotificationKindsInput {
  config: AppConfig;
  invitationRepository: MinistryInvitationRepository;
  churchRepository: ChurchRepository;
  churchModuleRepository: ChurchModuleRepository;
  ministryRepository: MinistryRepository;
  roleRepository: RoleRepository;
  membershipRepository: MinistryMembershipRepository;
  volunteerTransferRepository: VolunteerTransferRepository;
  ownershipTransferRepository: OwnershipTransferRepository;
  schedulingFacts: ISchedulingNotificationFacts;
  emailPreparer: EmailPreparer;
  /** Base URL of the web app, for deep links in emails. */
  webBaseUrl: string;
  /** Whose stored bell counts a retention warning (spec #1555). */
  billingAudienceRepository: BillingAudienceRepository;
  /** The retention period, and the overdue Bill a retention warning names (#1913). */
  platformSettingsRepository: BillingNotificationKindsDependencies['platformSettingsRepository'];
  billingStanding: BillingNotificationKindsDependencies['billingStanding'];
  /** What a Transactional email's Bill and charge are as it is delivered (#1913). */
  chargeRepository: BillingNotificationKindsDependencies['chargeRepository'];
  billNoticeRepository: BillingNotificationKindsDependencies['billNoticeRepository'];
  /** Billing's notices reach only who may still see the bills, or manage Modules. */
  authorityManager: BillingNotificationKindsDependencies['authorityManager'];
}
