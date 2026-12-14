import { m } from '@church/i18n/messages';
import type {
  MinistryGuideStep,
  MinistryTab,
} from '@/shared/components/ministry-sections.types';

/** Routed tabs, in the order #385 fixes: Core's, with Scheduling's in between; Settings is ChurchAdmin-only. */
export const ministryTabs: MinistryTab[] = [
  {
    to: '/app/ministries/$ministryId/operational',
    label: m.ministry_tab_structure,
  },
  {
    to: '/app/ministries/$ministryId/members',
    label: m.ministry_tab_members,
  },
  // Scheduling
  {
    to: '/app/ministries/$ministryId/usual-setup',
    label: m.ministry_tab_usual_setup,
  },
  {
    to: '/app/ministries/$ministryId/event-groups',
    label: m.ministry_tab_event_groups,
  },
  {
    to: '/app/ministries/$ministryId/settings',
    label: m.ministry_tab_settings,
    adminOnly: true,
  },
];

/** The setup guide's steps: Core's Sectors and Roles, then Scheduling's Usual Setup. */
export const ministryGuideSteps: MinistryGuideStep[] = [
  { id: 'sectors', label: m.ministry_setup_guide_step_sectors },
  { id: 'roles', label: m.ministry_setup_guide_step_roles },
  { id: 'usual-setup', label: m.ministry_setup_guide_step_usual_setup },
];
