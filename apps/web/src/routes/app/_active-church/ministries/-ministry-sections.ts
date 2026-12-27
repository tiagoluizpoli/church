import { m } from '@church/i18n/messages';
import {
  schedulingMinistryGuideSteps,
  schedulingMinistryModule,
  schedulingMinistryTabs,
} from '@/features/scheduling/utils/ministry-sections';
import type {
  MinistryGuideInput,
  MinistryTabsInput,
  ShownMinistryModulesInput,
} from '@/routes/app/_active-church/ministries/-ministry-sections.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type {
  MinistryGuideStep,
  MinistryModuleRow,
  MinistryTab,
} from '@/shared/components/ministry-sections.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { isModuleOff } from '@/shared/utils/module-state';

/** Routed tabs, in the order #385 fixes: Core's, with Scheduling's in between; Settings is ChurchAdmin-only while it has no Módulos card for a leader. */
export const ministryTabs = ({
  showsScheduling,
  showsModules,
}: MinistryTabsInput): MinistryTab[] => [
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
    adminOnly: !showsModules,
  },
];

/** The setup guide's steps: Core's Sectors and Roles, then Scheduling's. */
export const ministryGuideSteps = ({
  showsScheduling,
}: MinistryGuideInput): MinistryGuideStep[] => [
  { id: 'sectors', label: m.ministry_setup_guide_step_sectors },
  { id: 'roles', label: m.ministry_setup_guide_step_roles },
  ...(showsScheduling ? schedulingMinistryGuideSteps : []),
];

/** One row per Module that Ministries serve, in the Módulos card of Settings. */
const ministryModules: MinistryModuleRow[] = [schedulingMinistryModule];

/** The rows of the Modules that are on which the caller may read for this Ministry. */
export function useShownMinistryModules({
  ministryId,
}: ShownMinistryModulesInput): MinistryModuleRow[] {
  const { access, modulesOn } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const record = { churchId, ministryId };
  return ministryModules.filter(
    ({ module, mayRead }) =>
      !isModuleOff({ module, modulesOn }) && mayRead({ access, record }),
  );
}
