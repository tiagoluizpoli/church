import type { ComponentProps } from 'react';
import type { Button } from '@/components/ui/button';
import type { AnswersRemind } from '@/features/scheduling/hooks/use-answers-remind.types';

export interface AnswersRemindButtonProps {
  remind: AnswersRemind;
  /** Who hasn't answered yet: the count the label carries. */
  count: number;
  size?: ComponentProps<typeof Button>['size'];
  /** "Lembrar (16)" instead of "Lembrar quem não confirmou (16)". */
  short?: boolean;
}
