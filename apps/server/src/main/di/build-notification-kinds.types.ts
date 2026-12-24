import type { AppConfig } from '@church/app-config';
import type { BillingAudienceRepository } from '@/modules/billing/domain/contracts/infrastructure/billing-audience.repository';
import type { BillingPermissionQuestion } from '@/modules/billing/domain/permissions/billing-access';
import type { IAuthorityManager } from '@/modules/core/domain/contracts/application/authority-manager';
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
  /** Billing's notices reach only who may still see the bills. */
  authorityManager: Pick<
    IAuthorityManager<BillingPermissionQuestion>,
    'decidePermission'
  >;
}
