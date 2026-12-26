import { isAxiosError } from 'axios';

interface ForbiddenErrorInput {
  error: unknown;
}

// A file of its own: the route guard is in the entry chunk, and importing this
// from planning-admin.utils would put that whole module there too.
export function isForbiddenError({ error }: ForbiddenErrorInput): boolean {
  return isAxiosError(error) && error.response?.status === 403;
}
