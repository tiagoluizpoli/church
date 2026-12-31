import type { LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import type { ChipTone } from '@/shared/components/kind-chip.types';
import type {
  HeldPermission,
  OwnPermission,
} from '@/shared/hooks/caller-access.types';

/** What marks a Module on screen. */
export interface ModuleLook {
  icon: LucideIcon;
  tone: ChipTone;
}

/** One thing a Module gives the Church, and the screen where it happens. */
export interface ModuleResult {
  /** The screen's name, as the menu has it. */
  screen: () => string;
  to: LinkProps['to'];
  /** What the menu asks before it lists the screen. */
  permission: HeldPermission | OwnPermission;
  text: () => string;
  icon: LucideIcon;
  tone: ChipTone;
}

export interface RetentionPeriodInput {
  months: number;
}

export interface RetentionDayInput {
  day: string;
}

/** A Module's own words that speak of its data. */
export interface RetentionTexts {
  turnOffRetention: (input: RetentionPeriodInput) => string;
  offKept: (input: RetentionDayInput) => string;
  offKeptRefused: (input: RetentionDayInput) => string;
  offTold: (input: RetentionDayInput) => string;
  offToldRefused: (input: RetentionDayInput) => string;
  offDeleted: (input: RetentionDayInput) => string;
}

/** A Module's own words for the first of Início's setup steps still left. */
export interface NextStepTexts {
  nextMinistries: () => string;
  nextSectorsAndRoles: () => string;
  nextCycle: () => string;
}

export interface WaitingTimeInput {
  time: string;
}

/** A Module's own words while a running Event holds its turn-off. */
export interface WaitingTexts {
  waiting: (input: WaitingTimeInput) => string;
  automaticWaiting: (input: WaitingTimeInput) => string;
}
