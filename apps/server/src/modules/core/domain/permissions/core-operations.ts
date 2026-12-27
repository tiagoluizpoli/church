import type { CorePermission } from './core-access';
import type { OperationDeclarations } from './operation-declaration';

/**
 * What each Core operation asks for (spec #1543). Tests check it against the
 * OpenAPI document and the authorization matrix; it enforces nothing at runtime.
 */
export const coreOperations: OperationDeclarations<CorePermission> = {
  getChurchSettings: { permission: 'core:church-settings.view' },
  getChurchSlugAvailability: { permission: 'core:church-settings.view' },
  getChurchAddressUsage: { permission: 'core:church-settings.view' },
  getSetupProgress: { permission: 'core:church-settings.view' },

  updateChurchSettings: { permission: 'core:church-settings.change' },
  uploadChurchLogo: { permission: 'core:church-settings.change' },
  restoreChurchLogo: { permission: 'core:church-settings.change' },
  removeChurchLogo: { permission: 'core:church-settings.change' },

  getChurchModules: { permission: 'core:modules.view' },

  updateChurchModules: { permission: 'core:modules.change' },
  cancelModuleTurnOff: { permission: 'core:modules.change' },

  listCycles: { permission: 'core:calendar.view' },
  getCycle: { permission: 'core:calendar.view' },
  getCycleAnchors: { permission: 'core:calendar.view' },
  getCycleOpenSummary: { permission: 'core:calendar.view' },
  previewPlanningEventCancellation: { permission: 'core:calendar.view' },
  previewPlanningEventEdit: { permission: 'core:calendar.view' },
  previewPlanningEventMove: { permission: 'core:calendar.view' },
  previewPlanningEventTimeBlockCancellation: {
    permission: 'core:calendar.view',
  },
  previewPlanningEventTimeBlockMove: { permission: 'core:calendar.view' },

  createCycle: { permission: 'core:calendar.change' },
  updateCycle: { permission: 'core:calendar.change' },
  deleteCycle: { permission: 'core:calendar.change' },
  openCycle: { permission: 'core:calendar.change' },
  applyPlanningTemplates: { permission: 'core:calendar.change' },
  createPlanningEvent: { permission: 'core:calendar.change' },
  updatePlanningEvent: { permission: 'core:calendar.change' },
  updatePlanningEventDetails: { permission: 'core:calendar.change' },
  editPlanningEvent: { permission: 'core:calendar.change' },
  movePlanningEvent: { permission: 'core:calendar.change' },
  cancelPlanningEvent: { permission: 'core:calendar.change' },
  deletePlanningEvent: { permission: 'core:calendar.change' },
  setPlanningEventHidden: { permission: 'core:calendar.change' },
  createPlanningEventTimeBlock: { permission: 'core:calendar.change' },
  updatePlanningEventTimeBlock: { permission: 'core:calendar.change' },
  movePlanningEventTimeBlock: { permission: 'core:calendar.change' },
  cancelPlanningEventTimeBlock: { permission: 'core:calendar.change' },
  deletePlanningEventTimeBlock: { permission: 'core:calendar.change' },
  setPlanningEventTimeBlockHidden: { permission: 'core:calendar.change' },

  listEventTemplates: { permission: 'core:event-templates.view' },
  getEventTemplate: { permission: 'core:event-templates.view' },
  getEventTemplateUsage: { permission: 'core:event-templates.view' },
  listTemplatePrecedences: { permission: 'core:event-templates.view' },

  createEventTemplate: { permission: 'core:event-templates.change' },
  updateEventTemplate: { permission: 'core:event-templates.change' },
  deleteEventTemplate: { permission: 'core:event-templates.change' },
  changeTemplatePrecedence: { permission: 'core:event-templates.change' },

  listMinistries: { permission: 'core:ministries.view' },
  listMinistryDirectory: { permission: 'core:ministries.view' },
  getMinistry: { permission: 'core:ministries.view' },
  getMinistrySummary: { permission: 'core:ministries.view' },

  createMinistry: { permission: 'core:ministries.change' },
  renameMinistry: { permission: 'core:ministries.change' },
  archiveMinistry: { permission: 'core:ministries.change' },

  listMinistryRoles: { permission: 'core:ministry-structure.view' },
  listSectors: { permission: 'core:ministry-structure.view' },

  createMinistryRole: { permission: 'core:ministry-structure.change' },
  renameMinistryRole: { permission: 'core:ministry-structure.change' },
  archiveMinistryRole: { permission: 'core:ministry-structure.change' },
  createSector: { permission: 'core:ministry-structure.change' },
  renameSector: { permission: 'core:ministry-structure.change' },
  archiveSector: { permission: 'core:ministry-structure.change' },

  listMinistryMembers: { permission: 'core:ministry-members.view' },
  listMinistryAddCandidates: { permission: 'core:ministry-members.view' },

  addMinistryMember: { permission: 'core:ministry-members.change' },
  undoMinistryMemberAdd: { permission: 'core:ministry-members.change' },
  setMinistryRoles: { permission: 'core:ministry-members.change' },
  endMinistryMembership: { permission: 'core:ministry-members.change' },

  listPeople: { permission: 'core:people.view' },
  getPerson: { permission: 'core:people.view' },

  grantAccessRole: { permission: 'core:access-roles.change' },
  revokeAccessRole: {
    permission: 'core:access-roles.change',
    onYourself: 'core:own-access-roles.change',
  },
  getOwnOwnershipTransfer: { permission: 'core:own-notifications.view' },
  startOwnershipTransfer: { permission: 'core:ownership.change' },
  cancelOwnershipTransfer: { permission: 'core:ownership.change' },
  changeMinistryAccess: {
    permission: 'core:access-roles.change',
    onYourself: 'core:own-access-roles.change',
  },

  listInvitations: { permission: 'core:invitations.view' },
  getInvitation: { permission: 'core:invitations.view' },

  mintMinistryInvitation: { permission: 'core:invitations.change' },
  resendMinistryInvitation: { permission: 'core:invitations.change' },
  revokeMinistryInvitation: { permission: 'core:invitations.change' },
  mintAdminInvitation: { permission: 'core:invitations.change' },
  resendChurchInvitation: { permission: 'core:invitations.change' },
  revokeChurchInvitation: { permission: 'core:invitations.change' },

  getNotifications: { permission: 'core:own-notifications.view' },
  getNotificationMinistryOptions: { permission: 'core:own-notifications.view' },

  markNotificationRead: { permission: 'core:own-notifications.change' },
  markAllNotificationsRead: { permission: 'core:own-notifications.change' },

  getVolunteerDashboard: { permission: 'core:own-dashboard.view' },

  getPublicChurchProfile: { noPermission: 'public' },
  listPublicChurchEvents: { noPermission: 'public' },
  previewChurchInvitation: { noPermission: 'public' },
  requestChurchInvitationVerificationCode: { noPermission: 'public' },
  redeemChurchInvitation: { noPermission: 'public' },
  declineChurchInvitation: { noPermission: 'public' },

  listActiveChurchOptions: { noPermission: 'outside-any-church' },
  getActiveChurchStatus: { noPermission: 'outside-any-church' },
  selectActiveChurch: { noPermission: 'outside-any-church' },
  getChurchInvitationReviewStatus: { noPermission: 'outside-any-church' },
  acceptChurchInvitation: { noPermission: 'outside-any-church' },
  getMinistryInvitationStatus: { noPermission: 'outside-any-church' },
  acceptMinistryInvitation: { noPermission: 'outside-any-church' },
  declineMinistryInvitation: { noPermission: 'outside-any-church' },
  getVolunteerTransferPreview: { noPermission: 'outside-any-church' },
  confirmVolunteerTransfer: { noPermission: 'outside-any-church' },
  getAccountDeletion: { noPermission: 'outside-any-church' },
  deleteAccount: { noPermission: 'outside-any-church' },
  getAccountPhoto: { noPermission: 'outside-any-church' },
  uploadAccountPhoto: { noPermission: 'outside-any-church' },
  removeAccountPhoto: { noPermission: 'outside-any-church' },

  getCallerCapabilities: { noPermission: 'own-capabilities' },

  debugGetChurchInvitationVerificationCode: { noPermission: 'closed' },
  debugGetInvitationLink: { noPermission: 'closed' },

  'GET /api/auth/{*}': { noPermission: 'better-auth' },
  'POST /api/auth/{*}': { noPermission: 'better-auth' },
};
