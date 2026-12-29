import { churchSlugRefusal } from '@church/domain-rules/church-slug';
import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { isAxiosError } from 'axios';
import {
  PublicChurchNotFound,
  PublicChurchPage,
} from '@/features/core/public-church/components/public-church-page';
import { ShellErrorFallback } from '@/shared/components/route-fallbacks';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { isOutageError } from '@/shared/utils/outage';
import { SERVER_ERROR_RETRIES, shouldRetry } from '@/utils/api';
import { publicChurchProfileApi } from '@/utils/api-instances';

const NOT_FOUND_STATUS = 404;

/** The sign-in-free Public Church Profile at the web root. */
export const Route = createFileRoute('/$slug')({
  loader: async ({ context, params: { slug } }) => {
    // No Church can hold a malformed or reserved slug: skip the read.
    if (churchSlugRefusal(slug)) throw notFound();
    try {
      const profile = await context.queryClient.ensureQueryData({
        queryKey: ['public-church-profile', slug],
        queryFn: () => publicChurchProfileApi.getPublicChurchProfile(slug),
        meta: { showsOwnError: true },
        // An outage fails at once and shows the reconnecting state, which retries on readiness.
        retry: (failureCount, error) =>
          !isOutageError(error) &&
          shouldRetry({
            failureCount,
            error,
            serverErrorRetries: SERVER_ERROR_RETRIES,
          }),
      });
      // An old slug answers with the current one: move there, keeping no history entry.
      if (profile.slug !== slug) {
        throw redirect({
          to: '/$slug',
          params: { slug: profile.slug },
          replace: true,
        });
      }
      return profile;
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === NOT_FOUND_STATUS) {
        throw notFound();
      }
      throw error;
    }
  },
  component: PublicChurchRoute,
  notFoundComponent: PublicChurchNotFound,
  errorComponent: ShellErrorFallback,
});

function PublicChurchRoute() {
  const profile = Route.useLoaderData();
  // The same words the server put in the HTML.
  useDocumentTitle({ name: profile.name });
  return <PublicChurchPage profile={profile} />;
}
