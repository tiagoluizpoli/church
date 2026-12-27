import { m } from '@church/i18n/messages';
import { MinistrySchedulingRow } from '@/features/scheduling/components/ministry-scheduling-row';
import type {
  MinistryGuideStep,
  MinistryModuleRow,
  MinistryTab,
} from '@/shared/components/ministry-sections.types';

/** Scheduling's Ministry tabs, which sit between Core's Members and Settings. */
export const schedulingMinistryTabs: MinistryTab[] = [
  {
    to: '/app/ministries/$ministryId/usual-setup',
    label: m.ministry_tab_usual_setup,
  },
  {
    to: '/app/ministries/$ministryId/event-groups',
    label: m.ministry_tab_event_groups,
  },
];

/** Scheduling's setup guide step, after Core's Sectors and Roles. */
export const schedulingMinistryGuideSteps: MinistryGuideStep[] = [
  { id: 'usual-setup', label: m.ministry_setup_guide_step_usual_setup },
];

/** Scheduling's row in the Módulos card. */
export const schedulingMinistryModule: MinistryModuleRow = {
  module: 'scheduling',
  mayRead: ({ access, record }) =>
    access.can({ permission: 'scheduling:usual-setup.view', record }),
  Row: MinistrySchedulingRow,
};
