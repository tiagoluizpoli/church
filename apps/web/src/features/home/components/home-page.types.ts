import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WidgetDefinition } from '@/features/home/components/home-widget-registry.types';
import type { HomeRole } from '@/features/home/lib/priority.types';
import type { HomeNotice } from '@/shared/utils/home-notice';

export interface HomePageProps {
  notice: HomeNotice;
}

export interface HomeBannersProps {
  notice: HomeNotice;
}

export interface PlainWelcomeProps {
  churchId: string;
}

export interface HomeRoleSectionProps {
  role: HomeRole;
  /** Shown only when the caller holds more than one role; otherwise only screen readers hear it. */
  titled: boolean;
  /** Whether the scheduling section covers the whole Church rather than the caller's ministries. */
  churchWide: boolean;
  children: ReactNode;
}

export interface WidgetCellsInput {
  widgets?: WidgetDefinition[];
}

/** A Home section's icon, its name (the sidebar group's) and its one-line hint. */
export interface RoleLook {
  Icon: LucideIcon;
  title: () => string;
  hint: (churchWide: boolean) => string;
}
