import { m } from '@church/i18n/messages';
import type { MinistryGuideStep } from '@/shared/components/ministry-sections.types';

/** Scheduling's setup guide step, after Core's Sectors and Roles. */
export const schedulingMinistryGuideSteps: MinistryGuideStep[] = [
  { id: 'usual-setup', label: m.ministry_setup_guide_step_usual_setup },
];
