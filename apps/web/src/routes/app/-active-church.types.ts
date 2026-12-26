import type { BreadcrumbSegmentOverride } from '@/shared/components/breadcrumb-segment-override.types';

export interface ActiveChurchContentsProps {
  churchId: string;
  breadcrumbOverrides?: BreadcrumbSegmentOverride[];
}
