import { getAccount } from '@/infrastructure/api/account';
import { getActiveChurch } from '@/infrastructure/api/active-church';
import { getAssign } from '@/infrastructure/api/assign';
import { getBilling } from '@/infrastructure/api/billing';
import { getCallerCapabilities } from '@/infrastructure/api/caller-capabilities';
import { getChurchSettings } from '@/infrastructure/api/church-settings';
import { getExport } from '@/infrastructure/api/export';
import { getInvitations } from '@/infrastructure/api/invitations';
import { getMinistries } from '@/infrastructure/api/ministries';
import { getNotifications } from '@/infrastructure/api/notifications';
import { getPeople } from '@/infrastructure/api/people';
import { getPlanning } from '@/infrastructure/api/planning';
import { getPrepare } from '@/infrastructure/api/prepare';
import { getPublicChurchProfile } from '@/infrastructure/api/public-church-profile';
import { getRedemption } from '@/infrastructure/api/redemption';
import { getSetup } from '@/infrastructure/api/setup';
import { getSwapRequests } from '@/infrastructure/api/swap-requests';
import { getVolunteer } from '@/infrastructure/api/volunteer';

const generatedVolunteerApi = getVolunteer();

export const adminApi = {
  ...getMinistries(),
  ...getPlanning(),
  ...getPrepare(),
  ...getAssign(),
  ...getSwapRequests(),
};
export const volunteerApi = {
  ...generatedVolunteerApi,
};
export const activeChurchApi = getActiveChurch();
export const notificationsApi = getNotifications();
export const redemptionApi = getRedemption();
export const callerCapabilitiesApi = getCallerCapabilities();
export const invitationsApi = getInvitations();
export const peopleApi = getPeople();
export const setupApi = getSetup();
export const churchSettingsApi = getChurchSettings();
export const publicChurchProfileApi = getPublicChurchProfile();
export const exportApi = getExport();
export const billingApi = getBilling();
export const accountApi = getAccount();
