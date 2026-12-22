import { createFileRoute } from '@tanstack/react-router';
import { TermsPage } from '@/features/billing/components/terms-page';

/** The sign-in-free Terms of Use, one page per version. */
export const Route = createFileRoute('/terms/$version')({
  component: TermsRoute,
});

function TermsRoute() {
  const { version } = Route.useParams();
  return <TermsPage version={version} />;
}
