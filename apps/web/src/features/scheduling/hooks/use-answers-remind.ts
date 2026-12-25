import { m } from '@church/i18n/messages';
import {
  compareInstants,
  formatTimeOfDay,
  millisecondsBetween,
  now,
  parseInstant,
} from '@lunalabs/time';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useEffect, useState } from 'react';
import { z } from 'zod';
import { availabilityStatusQueryKey } from '@/features/scheduling/components/availability-status-query';
import type { ScheduleScope } from '@/features/scheduling/components/availability-status-section.types';
import type {
  AnswersRemind,
  UseAnswersRemindInput,
} from '@/features/scheduling/hooks/use-answers-remind.types';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { churchTimeOfDay } from '@/shared/utils/church-time';
import { adminApi } from '@/utils/api-instances';

const COOLDOWN_CLOCK_REFRESH_MS = 60_000;

const remindRefusalSchema = z.object({
  error: z.string(),
  message: z.string(),
  remindAvailableAt: z.iso.datetime().optional(),
});

/**
 * "Lembrar quem não confirmou": sends the reminder and tracks its cooldown,
 * from the answers read, the last send or a cooldown refusal, whichever ends
 * last. The clock re-renders the button when the cooldown ends.
 */
export function useAnswersRemind({
  cycleId,
  ministryId,
  remindAvailableAt: readCooldown,
}: UseAnswersRemindInput): AnswersRemind {
  const queryClient = useQueryClient();
  const { churchTimezone } = useTimezone();
  function refreshAnswers({ cycleId, ministryId }: ScheduleScope) {
    return queryClient.invalidateQueries({
      queryKey: availabilityStatusQueryKey({ cycleId, ministryId }),
    });
  }
  const remindMutation = useMutation({
    mutationFn: ({ cycleId, ministryId }: ScheduleScope) =>
      adminApi.remindSchedule(cycleId, { ministryId }),
    onSuccess: (_data, scope) => refreshAnswers(scope),
    onError: (_error, scope) => refreshAnswers(scope),
  });
  const currentRemind =
    remindMutation.variables?.cycleId === cycleId &&
    remindMutation.variables.ministryId === ministryId;
  const pending = currentRemind && remindMutation.isPending;
  const failed = currentRemind && remindMutation.isError;
  const errorData: unknown =
    currentRemind && isAxiosError<unknown>(remindMutation.error)
      ? remindMutation.error.response?.data
      : undefined;
  const parsedRefusal = remindRefusalSchema.safeParse(errorData);
  const refusal = parsedRefusal.success ? parsedRefusal.data : undefined;
  const refusedUntil =
    refusal?.error === 'REMIND_ON_COOLDOWN'
      ? refusal.remindAvailableAt
      : undefined;
  const cooldownInstants = [
    readCooldown,
    currentRemind ? remindMutation.data?.remindAvailableAt : undefined,
    refusedUntil,
  ]
    .filter((value) => value != null)
    .map((value) => parseInstant({ value }));
  // list-order: cooldown instants from three places, to pick the latest
  const remindAvailableAt = cooldownInstants
    .sort((left, right) => compareInstants({ left, right }))
    .at(-1);
  const [currentInstant, setCurrentInstant] = useState(now);
  useEffect(() => {
    if (!remindAvailableAt) return;
    const availableAt = remindAvailableAt;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function refreshClock() {
      const current = now();
      setCurrentInstant(current);
      const remaining = millisecondsBetween({
        start: current,
        end: availableAt,
      });
      if (remaining > 0) {
        const delay = Math.min(remaining, COOLDOWN_CLOCK_REFRESH_MS);
        timer = setTimeout(refreshClock, delay);
      }
    }
    refreshClock();
    return () => clearTimeout(timer);
  }, [remindAvailableAt]);
  const coolingDown = remindAvailableAt
    ? compareInstants({ left: currentInstant, right: remindAvailableAt }) < 0
    : false;
  const cooldownWallTime = remindAvailableAt
    ? churchTimeOfDay({ value: remindAvailableAt, timeZone: churchTimezone })
    : undefined;
  const cooldownTime = cooldownWallTime
    ? formatTimeOfDay({ time: cooldownWallTime })
    : '';
  return {
    remind: () => {
      if (!coolingDown) remindMutation.mutate({ cycleId, ministryId });
    },
    pending,
    coolingDown,
    cooldownTime,
    errorMessage: failed
      ? refusedUntil && coolingDown
        ? m.answers_remind_cooldown({ time: cooldownTime })
        : (refusal?.message ?? m.answers_remind_error())
      : undefined,
  };
}
