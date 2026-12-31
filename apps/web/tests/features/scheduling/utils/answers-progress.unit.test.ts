import { parseCalendarDay } from '@lunalabs/time';
import { describe, expect, it } from 'vitest';
import { answersProgress } from '@/features/scheduling/utils/answers-progress';

const churchDay = parseCalendarDay({ value: '2030-08-20' });

describe('answersProgress', () => {
  it('counts who was asked and has not answered yet', () => {
    expect(
      answersProgress({
        answers: { asked: 5, confirmed: 2, answerBy: null },
        churchDay,
      }).pending,
    ).toBe(3);
  });

  it('has no passed deadline without one', () => {
    expect(
      answersProgress({
        answers: { asked: 5, confirmed: 2, answerBy: null },
        churchDay,
      }).deadlinePassed,
    ).toBe(false);
  });

  it.each([
    ['2030-08-19', true],
    ['2030-08-20', false],
    ['2030-08-21', false],
  ])('says a deadline of %s has passed on 2030-08-20: %s', (answerBy, passed) => {
    expect(
      answersProgress({
        answers: { asked: 5, confirmed: 2, answerBy },
        churchDay,
      }).deadlinePassed,
    ).toBe(passed);
  });
});
