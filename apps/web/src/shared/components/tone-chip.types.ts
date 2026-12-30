import type { LucideIcon } from 'lucide-react';
import type { ChipTone } from '@/shared/components/kind-chip.types';

export interface ToneChipProps {
  icon: LucideIcon;
  tone: ChipTone;
  className?: string;
}
