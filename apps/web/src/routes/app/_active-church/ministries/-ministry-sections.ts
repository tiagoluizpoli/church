import { m } from '@church/i18n/messages';
import {
  schedulingMinistryGuideSteps,
  schedulingMinistryModule,
  schedulingMinistryTabs,
} from '@/features/scheduling/utils/ministry-sections';
import type {
  MinistryGuideStep,
  MinistryModuleRow,
  MinistryTab,
} from '@/shared/components/ministry-sections.types';

interface MinistrySectionsInput {
  /** False for a Ministry that stopped serving Scheduling, and while the Church has it off. */
  showsScheduling: boolean;
}

/** Routed tabs, in the order #385 fixes: Core's, with Scheduling's in between; Settings is ChurchAdmin-only. */
export const ministryTabs = ({
  showsScheduling,
}: MinistrySectionsInput): MinistryTab[] => [
  {
    to: '/app/ministries/$ministryId/operational',
    label: m.ministry_tab_structure,
  },
  {
    to: '/app/ministries/$ministryId/members',
    label: m.ministry_tab_members,
  },
  ...(showsScheduling ? schedulingMinistryTabs : []),
  {
    to: '/app/ministries/$ministryId/settings',
    label: m.ministry_tab_settings,
    adminOnly: true,
  },
];

/** The setup guide's steps: Core's Sectors and Roles, then Scheduling's. */
export const ministryGuideSteps = ({
  showsScheduling,
}: MinistrySectionsInput): MinistryGuideStep[] => [
  { id: 'sectors', label: m.ministry_setup_guide_step_sectors },
  { id: 'roles', label: m.ministry_setup_guide_step_roles },
  ...(showsScheduling ? schedulingMinistryGuideSteps : []),
];

/** One row per Module that Ministries serve, in the Módulos card of Settings. */
export const ministryModules: MinistryModuleRow[] = [schedulingMinistryModule];
