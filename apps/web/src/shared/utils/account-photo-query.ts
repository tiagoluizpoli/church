import { queryOptions } from '@tanstack/react-query';
import { accountApi } from '@/utils/api-instances';

interface AccountPhotoQueryInput {
  /** The signed-in User: the cached answer is theirs alone. */
  userId: string;
}

/**
 * The one read of the caller's Account photo, shared by the user menu and
 * "Minha conta" (spec #1773, section 7). Keyed by the User, so on a shared
 * device the next person to sign in never gets the previous one's photo.
 */
export function accountPhotoQuery({ userId }: AccountPhotoQueryInput) {
  return queryOptions({
    queryKey: ['account', 'photo', userId] as const,
    queryFn: () => accountApi.getAccountPhoto(),
    // A failed read leaves the initials in place: nothing to toast.
    meta: { showsOwnError: true },
  });
}
