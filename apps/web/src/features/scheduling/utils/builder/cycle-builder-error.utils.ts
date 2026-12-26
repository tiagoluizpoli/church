import { isAxiosError } from 'axios';
import { z } from 'zod';

interface BuilderErrorMessageInput {
  error: unknown;
  fallback: string;
}

const refusalSchema = z.object({ message: z.string().min(1) });

/** 4xx refusals are localized from the request locale; server and transport errors are not. */
export function builderErrorMessage({
  error,
  fallback,
}: BuilderErrorMessageInput): string {
  const response = isAxiosError<unknown>(error) ? error.response : undefined;
  // A 5xx body carries the server's generic text; the action's own message says more.
  const refusal = refusalSchema.safeParse(
    response && response.status < 500 ? response.data : undefined,
  );
  return refusal.success ? refusal.data.message : fallback;
}
