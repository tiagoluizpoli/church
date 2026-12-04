import type { LinkProps } from '@tanstack/react-router';
import type { LucideIcon } from 'lucide-react';

export interface AttentionRowProps {
  label: string;
  count: number;
  link: LinkProps;
  Icon: LucideIcon;
}

export interface PeopleRowProps {
  label: string;
  count: number;
  link: LinkProps;
  Icon: LucideIcon;
}
