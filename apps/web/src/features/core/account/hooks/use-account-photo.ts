import { m } from '@church/i18n/messages';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import type { GetAccountPhoto200 } from '@/infrastructure/api/churchAPI.schemas';
import { accountPhotoQuery } from '@/shared/utils/account-photo-query';
import { sessionQuery } from '@/shared/utils/entry-gate-cache';
import { requestErrorCode } from '@/shared/utils/request-error-message';
import { accountApi } from '@/utils/api-instances';

/** Each refusal the upload can answer with, in the person's own words. */
const UPLOAD_REFUSALS: Record<string, () => string> = {
  ACCOUNT_PHOTO_TOO_LARGE: () => m.error_account_photo_too_large(),
  ACCOUNT_PHOTO_TOO_SMALL: () => m.error_account_photo_too_small(),
  ACCOUNT_PHOTO_NOT_SQUARE: () => m.error_account_photo_not_square(),
  ACCOUNT_PHOTO_UNSUPPORTED_TYPE: () =>
    m.error_account_photo_unsupported_type(),
  RATE_LIMITED: () => m.account_photo_rate_limited(),
};

/** Another tab signed someone else in: this page's person is no longer the caller. */
export class SignedInElsewhereError extends Error {}

/** The translated message for a failed upload or removal. */
export function photoErrorMessage(error: unknown): string {
  if (error instanceof SignedInElsewhereError) {
    return m.account_photo_signed_in_elsewhere();
  }
  const code = requestErrorCode({ error });
  const refusal = code ? UPLOAD_REFUSALS[code] : undefined;
  return refusal ? refusal() : m.account_photo_failed();
}

/**
 * Sets and removes the caller's photo. Each answer replaces the shared read,
 * so the user menu follows without a reload.
 */
export function useAccountPhotoChanges(userId: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { queryKey } = accountPhotoQuery({ userId });
  // The request goes with whoever's cookie the browser holds now, so first
  // make sure that is still this page's person. An unread session rejects.
  const assertSamePerson = async () => {
    const session = await queryClient.fetchQuery({
      ...sessionQuery(),
      staleTime: 0,
    });
    if (session.data?.user.id === userId) return;
    // Show whoever is signed in now, or send a signed-out tab to sign-in.
    queryClient.removeQueries({ queryKey });
    await router.invalidate();
    throw new SignedInElsewhereError();
  };
  // A read in flight (closing the file picker refocuses the window and starts
  // one) would put the old photo back over the answer.
  const cancelRead = () => queryClient.cancelQueries({ queryKey });
  const apply = async (answer: GetAccountPhoto200) => {
    await cancelRead();
    queryClient.setQueryData(queryKey, answer);
  };
  const upload = useMutation({
    mutationFn: async (file: File) => {
      await assertSamePerson();
      return accountApi.uploadAccountPhoto({ file });
    },
    onMutate: cancelRead,
    onSuccess: apply,
  });
  const remove = useMutation({
    mutationFn: async () => {
      await assertSamePerson();
      return accountApi.removeAccountPhoto();
    },
    onMutate: cancelRead,
    onSuccess: apply,
  });
  return { upload, remove };
}
