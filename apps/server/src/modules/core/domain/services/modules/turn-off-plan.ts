import { compareInstants } from '@lunalabs/time';
import type { ChurchModule } from '../../entities/church-module';
import type {
  IsDueInput,
  MayApplyInput,
  PlanRunInput,
  RunPlan,
  TurningOffOfInput,
} from './turn-off-plan.types';

/** The Modules named that an automatic turn-off may be asked of: on, none waiting. */
export function turningOffOf({
  stored,
  modules,
}: TurningOffOfInput): ChurchModule[] {
  return stored.filter(
    ({ module, isOn, turningOff }) =>
      modules.includes(module) && isOn && !turningOff,
  );
}

/** Due once `from` has come. */
export function isDue({ from, at }: IsDueInput): boolean {
  return compareInstants({ left: from, right: at }) <= 0;
}

/** A due change applies once no time block runs, or at its latest time. */
export function mayApply({ latestAt, at, isRunning }: MayApplyInput): boolean {
  return !isRunning || (latestAt !== null && isDue({ from: latestAt, at }));
}

/**
 * What one run of the job does with the Church's Modules as read: the due
 * turn-offs that apply, the due ones that get their latest time (the first run
 * that finds one due sets it), and the waiting Locks that apply. An automatic
 * turn-off clears the Lock waiting on its Module, and so does any turn-off
 * applying with it: off once, the Lock never applies.
 */
export function planRun({ stored, at, isRunning }: PlanRunInput): RunPlan {
  const dueOffs = stored.filter(
    ({ turningOff }) =>
      turningOff && isDue({ from: turningOff.appliesNotBefore, at }),
  );
  const applyingOffs = dueOffs.filter(({ turningOff }) =>
    mayApply({ latestAt: turningOff?.latestAt ?? null, at, isRunning }),
  );
  const isApplying = (module: string) =>
    applyingOffs.some((state) => state.module === module);
  const capping = dueOffs.filter(
    ({ module, turningOff }) =>
      turningOff?.latestAt === null && !isApplying(module),
  );
  const applyingLocks = stored.filter(
    ({ module, turningOff, lockWaiting }) =>
      lockWaiting !== null &&
      turningOff?.kind !== 'automatic' &&
      !isApplying(module) &&
      mayApply({ latestAt: lockWaiting.latestAt, at, isRunning }),
  );
  return { applyingOffs, capping, applyingLocks };
}

export function isIdle({
  applyingOffs,
  capping,
  applyingLocks,
}: RunPlan): boolean {
  return (
    applyingOffs.length === 0 &&
    capping.length === 0 &&
    applyingLocks.length === 0
  );
}
