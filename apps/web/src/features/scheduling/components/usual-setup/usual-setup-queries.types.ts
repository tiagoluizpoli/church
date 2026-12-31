import type { SchedulingBreadcrumbInput } from '@/features/scheduling/hooks/scheduling-breadcrumb.types';

export interface UsualSetupScopeInput {
  churchId: string | undefined;
  ministryId: string;
}

export interface UseUsualSetupInput {
  ministryId: string;
}

export interface UseUsualSetupBlockBreadcrumbInput
  extends SchedulingBreadcrumbInput {
  churchId: string;
}
