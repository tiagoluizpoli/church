/**
 * Vitest 5.0.4 hands its global setup the cached modules as Buffers, so
 * formatting a stack through one throws `code.charCodeAt is not a function`
 * and hides the error. A copy without frames or cause prints the message.
 */
export async function showingSetupErrors<T>(
  setup: () => Promise<T>,
): Promise<T> {
  try {
    return await setup();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const plain = new Error(message);
    plain.stack = `Error: ${message}`;
    throw plain;
  }
}
