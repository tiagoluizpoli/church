import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import type {
  HomeRole,
  WidgetDefinition,
} from '@/shared/components/home-widget-registry.types';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';
import type { HomeNotice } from '@/shared/utils/home-notice';

export interface HomePageProps {
  notice: HomeNotice;
  /** Every Module's widgets, in Home's order, as the route assembles them. */
  widgets: WidgetDefinition[];
  /** Every Module's priority candidate sources, for the page-top line. */
  prioritySources: PrioritySource[];
  /** Whether nothing in Servindo needs a serving caller; `undefined` while unknown. */
  useServingQuiet: (props: HomeSectionProps) => boolean | undefined;
}

export interface ServingOrderProps {
  sectionProps: HomeSectionProps;
  useServingQuiet: HomePageProps['useServingQuiet'];
  children: (roles: HomeRole[]) => ReactNode;
}

export interface ClearUnheldSectionsInput {
  capacities: HomeCapacities | null;
  widgets: WidgetDefinition[];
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
