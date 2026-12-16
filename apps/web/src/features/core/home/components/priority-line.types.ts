import type { ChurchPriority } from '@/features/core/home/lib/priority.types';
import type { PrioritySource } from '@/shared/components/home-priority.types';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';
import type { HomeRole } from '@/shared/components/home-widget-registry.types';
import type { HomeCapacities } from '@/shared/hooks/use-home-capacities.types';

export interface PriorityLineProps extends HomeSectionProps {
  capacities: HomeCapacities;
  /** Every Module's candidate sources, as the Home route hands them. */
  sources: PrioritySource[];
  /** `church` in the church section; omitted at the page top, which says only "nothing waits". */
  section?: Extract<HomeRole, 'church'>;
}

export interface ChurchPrioritySpotlightProps {
  priority: ChurchPriority;
}
