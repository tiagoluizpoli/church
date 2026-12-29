import type { LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';
import type { HomeSectionProps } from '@/shared/components/home-section-props.types';

export interface AttentionRowProps {
  label: string;
  count: number;
  link: LinkProps;
  Icon: LucideIcon;
}

export interface PeopleRowProps {
  label: string;
  count: number;
  /** Whole percent of the Church. */
  share: number;
  /** Everyone in the Church, so a near-total share is not rounded to 100%. */
  total: number;
  tone: 'notice' | 'serve' | 'time';
  link: LinkProps;
}

export interface ShareLabelInput {
  count: number;
  share: number;
  total: number;
}

export interface AdminSummaryProps extends HomeSectionProps {
  /** What "Agora" says (`null`: nothing); `undefined` while it isn't known. */
  priority: { id: string } | null | undefined;
}
