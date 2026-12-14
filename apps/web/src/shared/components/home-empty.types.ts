import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export interface HomeEmptyProps {
  icon: LucideIcon;
  tone: 'time' | 'serve' | 'agenda' | 'notice' | 'answer';
  title: string;
  children: ReactNode;
}
