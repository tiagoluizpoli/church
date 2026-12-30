import { m } from '@church/i18n/messages';
import { CalendarCheck, ClipboardList, Clock } from 'lucide-react';
import type { ModuleResult } from '@/features/core/church-settings/components/module-texts.types';
import type { ChipTone } from '@/shared/components/kind-chip.types';
import type { SwitchableModule } from '@/shared/utils/module-state.types';

/** Each Module's own words and screens; one the app doesn't know yet isn't listed. */
export const MODULE_TEXTS = {
  scheduling: {
    icon: CalendarCheck,
    tone: 'serve' as ChipTone,
    name: m.church_modules_scheduling_name,
    description: m.church_modules_scheduling_description,
    on: m.church_modules_scheduling_on,
    off: m.church_modules_scheduling_off,
    turnOnTitle: m.church_modules_scheduling_turn_on_title,
    turnOffTitle: m.church_modules_scheduling_turn_off_title,
    turnOffRetention: m.church_modules_scheduling_turn_off_retention,
    turnOnEveryone: m.church_modules_scheduling_turn_on_everyone,
    turnOnFirst: m.church_modules_scheduling_turn_on_first,
    turnOnKept: m.church_modules_scheduling_turn_on_kept,
    turnOnDeleted: m.church_modules_scheduling_turn_on_deleted,
    waiting: m.church_modules_scheduling_waiting,
    automaticWaiting: m.church_modules_scheduling_automatic_waiting,
    nextMinistries: m.church_modules_scheduling_next_ministries,
    nextSectorsAndRoles: m.church_modules_scheduling_next_sectors_roles,
    nextCycle: m.church_modules_scheduling_next_cycle,
    offKept: m.church_modules_scheduling_off_kept,
    offKeptRefused: m.church_modules_scheduling_off_kept_refused,
    offTold: m.church_modules_scheduling_off_told,
    offToldRefused: m.church_modules_scheduling_off_told_refused,
    offDeleted: m.church_modules_scheduling_off_deleted,
    cancelled: m.church_modules_scheduling_turn_off_cancelled,
    cancelTooLate: m.church_modules_scheduling_cancel_too_late,
    results: [
      {
        screen: m.nav_availability,
        to: '/app/availability',
        permission: 'scheduling:own-availability.view',
        text: m.church_modules_scheduling_result_availability,
        icon: Clock,
        tone: 'time',
      },
      {
        screen: m.nav_schedules,
        to: '/app/schedules',
        permission: 'scheduling:schedules.view',
        text: m.church_modules_scheduling_result_schedules,
        icon: ClipboardList,
        tone: 'serve',
      },
      {
        screen: m.nav_my_schedule,
        to: '/app/my-schedule',
        permission: 'scheduling:own-schedule.view',
        text: m.church_modules_scheduling_result_my_schedule,
        icon: CalendarCheck,
        tone: 'agenda',
      },
    ] satisfies ModuleResult[],
  },
} satisfies Record<SwitchableModule, object>;

export const isKnown = (module: string): module is SwitchableModule =>
  module in MODULE_TEXTS;

/** A Module's name on screen; one the app doesn't know yet keeps its key. */
export const moduleName = (module: string) =>
  isKnown(module) ? MODULE_TEXTS[module].name() : module;
