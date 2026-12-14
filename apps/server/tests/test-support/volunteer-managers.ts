import { DbVolunteerHomeManager } from '@/application/db-volunteer-home-manager';
import { DbVolunteerManager } from '@/application/db-volunteer-manager';
import { SchedulingVolunteerHomeAnswer } from '@/application/scheduling-volunteer-home-answer';
import type { DbVolunteerHomeManagerDependencies } from '@/domain/contracts/application/volunteer-home-manager';
import type {
  DbVolunteerManagerDependencies,
  SchedulingVolunteerHomeAnswerDependencies,
} from '@/domain/contracts/application/volunteer-manager';

export type BuildVolunteerManagersInput = Omit<
  DbVolunteerHomeManagerDependencies,
  'homeAnswers'
> &
  DbVolunteerManagerDependencies &
  SchedulingVolunteerHomeAnswerDependencies;

/** Core's Home manager with Scheduling's answer, and Scheduling's manager, wired as the composition root does. */
export function buildVolunteerManagers(deps: BuildVolunteerManagersInput) {
  return {
    volunteerHomeManager: new DbVolunteerHomeManager({
      ...deps,
      homeAnswers: [new SchedulingVolunteerHomeAnswer(deps)],
    }),
    volunteerManager: new DbVolunteerManager(deps),
  };
}
