import { z } from 'zod';
import type { ChurchId } from '../../domain/branded-ids/church-id';
import type { ISetupProgressManager } from '../../domain/contracts/application/setup-progress-manager';
import { idSchema } from './id.dto';

export const setupProgressResponseSchema = z.object({
  churchId: idSchema,
  hasMinistry: z.boolean(),
  hasMinistryWithSectorsAndRoles: z.boolean(),
  hasInvitedLeader: z.boolean(),
  hasEventTemplate: z.boolean(),
  hasEverOpenedCycle: z.boolean(),
  /** A Module that costs money is on: Volunteer Scheduling, today. */
  hasPaidModuleOn: z.boolean(),
});

interface SetupProgressResponseInput {
  churchId: ChurchId;
  progress: Awaited<ReturnType<ISetupProgressManager['getSetupProgress']>>;
}

export const setupProgressMapper = {
  toResponse({ churchId, progress }: SetupProgressResponseInput) {
    return { churchId, ...progress };
  },
};
