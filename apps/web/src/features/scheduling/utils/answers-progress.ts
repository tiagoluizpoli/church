import { compareCalendarDays, parseCalendarDay } from '@lunalabs/time';
import type { AnswersProgressInput } from '@/features/scheduling/utils/answers-progress.types';

/**
 * Where a Schedule's answers stand: how many asked have not answered, and
 * whether the deadline to answer has passed. Respostas and the block footers
 * read the same numbers from here.
 */
export function answersProgress({ answers, churchDay }: AnswersProgressInput) {
  const answerBy = answers.answerBy
    ? parseCalendarDay({ value: answers.answerBy })
    : undefined;
  return {
    pending: answers.asked - answers.confirmed,
    answerBy,
    deadlinePassed: Boolean(
      answerBy && compareCalendarDays({ left: answerBy, right: churchDay }) < 0,
    ),
  };
}
