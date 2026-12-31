/** A run past its limit, or lost with a server that died while it ran. */
export class TimedJobTimeoutError extends Error {
  override name = 'TimedJobTimeoutError';
}
