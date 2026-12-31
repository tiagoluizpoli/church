import type { SchedulingPermission } from './scheduling-access';
import type { OperationDeclarations } from '@/modules/core/domain/permissions/operation-declaration';

/**
 * What each Volunteer Scheduling operation asks for (spec #1543). Tests check it
 * against the OpenAPI document and the authorization matrix; it enforces nothing
 * at runtime.
 */
export const schedulingOperations: OperationDeclarations<SchedulingPermission> =
  {
    listSchedules: { permission: 'scheduling:schedules.view' },
    getSchedule: { permission: 'scheduling:schedules.view' },
    getScheduleInsights: { permission: 'scheduling:schedules.view' },
    listScheduleSummaries: { permission: 'scheduling:schedules.view' },
    getCycleParticipation: { permission: 'scheduling:schedules.view' },
    getCycleBuilderData: { permission: 'scheduling:schedules.view' },
    getAssignmentProposal: { permission: 'scheduling:schedules.view' },
    getParticipationCompletion: { permission: 'scheduling:schedules.view' },
    listEligibleVolunteers: { permission: 'scheduling:schedules.view' },
    getScheduleExportData: { permission: 'scheduling:schedules.view' },
    getScheduleExportFile: { permission: 'scheduling:schedules.view' },
    getScheduleExportPreview: { permission: 'scheduling:schedules.view' },

    saveEventTimeBlockPreparation: {
      permission: 'scheduling:schedules.change',
    },
    createParticipationAssignment: {
      permission: 'scheduling:schedules.change',
    },
    moveParticipationAssignment: { permission: 'scheduling:schedules.change' },
    reassignParticipationAssignment: {
      permission: 'scheduling:schedules.change',
    },
    deleteParticipationAssignment: {
      permission: 'scheduling:schedules.change',
    },
    applyAssignmentProposal: { permission: 'scheduling:schedules.change' },
    publishCycle: { permission: 'scheduling:schedules.change' },
    sendScheduleUpdates: { permission: 'scheduling:schedules.change' },

    getAskPreview: { permission: 'scheduling:availability.view' },
    getCycleAvailabilityStatus: { permission: 'scheduling:availability.view' },

    askScheduleAvailability: { permission: 'scheduling:availability.change' },
    remindSchedule: { permission: 'scheduling:availability.change' },
    setAvailabilityDeadline: { permission: 'scheduling:availability.change' },

    listUsualSetup: { permission: 'scheduling:usual-setup.view' },
    getEventGroups: { permission: 'scheduling:usual-setup.view' },

    saveUsualSetupBlock: { permission: 'scheduling:usual-setup.change' },
    saveEventGroups: { permission: 'scheduling:usual-setup.change' },

    listMinistrySwapRequests: { permission: 'scheduling:swap-requests.view' },
    getMinistrySwapRequest: { permission: 'scheduling:swap-requests.view' },

    coverSwapRequest: { permission: 'scheduling:swap-requests.change' },
    keepSwapRequest: { permission: 'scheduling:swap-requests.change' },
    markSwapRequest: { permission: 'scheduling:swap-requests.change' },
    unmarkSwapRequest: { permission: 'scheduling:swap-requests.change' },
    undoSwapRequest: { permission: 'scheduling:swap-requests.change' },

    setMinistryDefaultDirection: {
      permission: 'scheduling:ministry-settings.change',
    },
    getMinistryScheduling: { permission: 'scheduling:usual-setup.view' },
    // A body with `serving` asks `scheduling:ministry-settings.change` too.
    updateMinistryScheduling: {
      permission: 'scheduling:ministry-minutes.change',
    },

    getPublishedVolunteerSchedule: {
      permission: 'scheduling:own-schedule.view',
    },
    getMinistrySchedule: { permission: 'scheduling:own-schedule.view' },
    getAssignmentDetail: { permission: 'scheduling:own-schedule.view' },

    listAvailabilityChecks: { permission: 'scheduling:own-availability.view' },
    getAvailabilityCheck: { permission: 'scheduling:own-availability.view' },

    answerAvailabilityCheck: {
      permission: 'scheduling:own-availability.change',
    },

    raiseSwapRequest: { permission: 'scheduling:own-swap-requests.change' },
    withdrawSwapRequest: { permission: 'scheduling:own-swap-requests.change' },

    getCycleAuditLog: { noPermission: 'closed' },
  };
