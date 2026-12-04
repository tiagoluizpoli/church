import type { UseQueryResult } from '@tanstack/react-query';
import type { HomeSectionProps } from '@/features/home/components/home-section-props';
import type { GetScheduleInsights200 } from '@/infrastructure/api/churchAPI.schemas';

export interface InsightsProps extends HomeSectionProps {
  scope: string;
  enabled?: boolean;
}

export interface Staffing {
  filled: number;
  needed: number;
}

export interface Availability {
  answered: number;
  asked: number;
}

export interface FormatPercentInput {
  percent: number;
}

export interface InsightsErrorInput {
  query: UseQueryResult<GetScheduleInsights200>;
}

export interface MeterToneInput {
  percent: number;
}

export interface MeterProps {
  percent: number;
  /** Fill class; the track stays visible at 0 so an empty meter still reads as one. */
  fill: string;
  thin?: boolean;
}

export interface TrendBarProps {
  /** Null when the Cycle had nothing to measure. */
  percent: number | null;
  /** The bar's fill class. */
  className: string;
}

export interface CoverageRingProps {
  percent: number;
}
