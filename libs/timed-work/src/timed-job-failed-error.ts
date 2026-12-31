/**
 * The error report for a job that keeps failing. Built fresh, with no message
 * and no cause: the job's error may carry a query, its values or personal data.
 */
export class TimedJobFailedError extends Error {
  override name = 'TimedJobFailedError';
}
