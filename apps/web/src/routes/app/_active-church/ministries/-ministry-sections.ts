import { m } from '@church/i18n/messages';
import { useMinistryScheduling } from '@/features/scheduling/hooks/use-ministry-scheduling';
import { useSchedulingMinistryEntry } from '@/features/scheduling/hooks/use-scheduling-ministry-entry';
import { schedulingMinistryGuideSteps } from '@/features/scheduling/utils/ministry-sections';
import type {
  MinistryGuideInput,
  MinistryInput,
  MinistryPlaces,
  MinistryTabsInput,
} from '@/routes/app/_active-church/ministries/-ministry-sections.types';
import { useCallerCapabilitiesScope } from '@/shared/components/caller-capabilities-scope';
import type {
  MinistryGuideStep,
  MinistrySettingsEntry,
  MinistryTab,
} from '@/shared/components/ministry-sections.types';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';
import { useModuleOff } from '@/shared/hooks/use-module-off';

/** Routed tabs, in the order #385 fixes. Settings is ChurchAdmin-only while no Module gives a leader something to set. */
export const ministryTabs = ({
  hasModules,
}: MinistryTabsInput): MinistryTab[] => [
  {
    to: '/app/ministries/$ministryId/operational',
    label: m.ministry_tab_structure,
  },
  {
    to: '/app/ministries/$ministryId/members',
    label: m.ministry_tab_members,
  },
  {
    to: '/app/ministries/$ministryId/settings',
    label: m.ministry_tab_settings,
    adminOnly: !hasModules,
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

/** False once the Ministry is known not to use Scheduling, or the Church has it off: until then, or if the read fails, the page stays as it is. */
export function useShowsScheduling({ ministryId }: MinistryInput): boolean {
  const schedulingOff = useModuleOff({ module: 'scheduling' });
  const scheduling = useMinistryScheduling({ ministryId }).data;
  return !schedulingOff && scheduling?.state !== 'stopped';
}

const GENERAL: MinistrySettingsEntry = {
  to: '/app/ministries/$ministryId/settings/general',
  name: m.ministry_settings_general,
};

/** The list of a Ministry's Configurações for the caller: Geral, then each Module in order. */
export function useMinistrySettingsEntries({
  ministryId,
}: MinistryInput): MinistryPlaces {
  const { access } = useCallerCapabilities();
  const churchId = useCallerCapabilitiesScope()?.churchId ?? '';
  const changesMinistries = access.can({
    permission: 'core:ministries.change',
    record: { churchId },
  });
  // One line per Module that Ministries use, in the order they are listed.
  const modules = [useSchedulingMinistryEntry({ ministryId })].filter(
    (entry) => entry !== null,
  );
  return { general: changesMinistries ? GENERAL : null, modules };
}
