import { DbVolunteerHomeManager } from '@/modules/core/application/db-volunteer-home-manager';
import type { DbVolunteerHomeManagerDependencies } from '@/modules/core/domain/contracts/application/volunteer-home-manager';
import { DbVolunteerManager } from '@/modules/scheduling/application/db-volunteer-manager';
import { SchedulingVolunteerHomeAnswer } from '@/modules/scheduling/application/scheduling-volunteer-home-answer';
import type {
  DbVolunteerManagerDependencies,
  SchedulingVolunteerHomeAnswerDependencies,
} from '@/modules/scheduling/domain/contracts/application/volunteer-manager';
import { InMemoryObjectStorage } from '@/tests/test-support/in-memory-object-storage';

export type BuildVolunteerManagersInput = Omit<
  DbVolunteerHomeManagerDependencies,
  'homeAnswers'
> &
  Omit<DbVolunteerManagerDependencies, 'objectStorage'> &
  SchedulingVolunteerHomeAnswerDependencies;

/** Core's Home manager with Scheduling's answer, and Scheduling's manager, wired as the composition root does. */
export function buildVolunteerManagers(deps: BuildVolunteerManagersInput) {
  return {
    volunteerHomeManager: new DbVolunteerHomeManager({
      ...deps,
      homeAnswers: [new SchedulingVolunteerHomeAnswer(deps)],
    }),
    volunteerManager: new DbVolunteerManager({
      ...deps,
      objectStorage: new InMemoryObjectStorage(),
    }),
  };
}
