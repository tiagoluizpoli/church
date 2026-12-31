import { type ITimedWorkPoller, TimedWorkPoller } from '@lunalabs/timed-work';
import type { CreateTimedWorkPollerInput } from './timed-work-poller.types';

/** Timed work's loop as the server runs it, logging on the app's logger. */
export function createTimedWorkPoller({
  app,
  timedWork,
}: CreateTimedWorkPollerInput): ITimedWorkPoller {
  return new TimedWorkPoller({
    runner: timedWork.runner,
    intervalMs: timedWork.pollIntervalMs,
    logError: (message) => app.log.error(message),
  });
}
