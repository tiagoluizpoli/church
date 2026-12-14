import type { AppConfig } from '@church/app-config';
import type { ISchedulingNotificationFacts } from '../../domain/contracts/application/scheduling-notification-facts';
import type { ChurchRepository } from '../../domain/contracts/infrastructure/church.repository';
import type { EmailPreparer } from '../../domain/contracts/infrastructure/email-sender';
import type { MinistryRepository } from '../../domain/contracts/infrastructure/ministry.repository';
import type { MinistryInvitationRepository } from '../../domain/contracts/infrastructure/ministry-invitation.repository';
import type { MinistryMembershipRepository } from '../../domain/contracts/infrastructure/ministry-membership.repository';
import type { RoleRepository } from '../../domain/contracts/infrastructure/role.repository';
import type { VolunteerTransferRepository } from '../../domain/contracts/infrastructure/volunteer-transfer.repository';

export interface BuildNotificationKindsInput {
  config: AppConfig;
  invitationRepository: MinistryInvitationRepository;
  churchRepository: ChurchRepository;
  ministryRepository: MinistryRepository;
  roleRepository: RoleRepository;
  membershipRepository: MinistryMembershipRepository;
  volunteerTransferRepository: VolunteerTransferRepository;
  schedulingFacts: ISchedulingNotificationFacts;
  emailPreparer: EmailPreparer;
  /** Base URL of the web app, for deep links in emails. */
  webBaseUrl: string;
}
