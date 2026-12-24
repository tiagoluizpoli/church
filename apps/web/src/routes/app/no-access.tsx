import { m } from '@church/i18n/messages';
import { createFileRoute, Link } from '@tanstack/react-router';
import { LogOut, UserRound } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { removedFromSearchSchema } from '@/shared/utils/membership-removal';

export const Route = createFileRoute('/app/no-access')({
  validateSearch: (search) => removedFromSearchSchema.parse(search),
  component: NoAccessRoute,
});

/** 44px on a phone, the compact 28px from md. */
const PHONE_TARGET = 'min-h-11 md:min-h-0';

function NoAccessRoute() {
  const { removedFrom } = Route.useSearch();
  const signOut = useSignOut();

  return (
    // Outside the shell, so it sets the padding the shell's <main> gives.
    <div className="workspace-page px-(--workspace-pad-x) py-(--workspace-pad-y)">
      <div className="workspace-section-header">
        <h1 className="text-balance font-semibold text-3xl tracking-[-0.02em] md:text-4xl">
          {m.no_access_title()}
        </h1>
        <p className="workspace-section-description">
          {removedFrom
            ? m.no_access_removed_from({ churchName: removedFrom })
            : m.no_access_generic_body()}
        </p>
        <div className="flex flex-wrap gap-2">
          {/* A person with no Church can still delete their account (W11). */}
          <Link
            to="/app/account"
            className={cn(buttonVariants({ variant: 'outline' }), PHONE_TARGET)}
          >
            <UserRound />
            {m.account_page_title()}
          </Link>
          <Button
            type="button"
            variant="outline"
            className={PHONE_TARGET}
            onClick={() => signOut()}
          >
            <LogOut />
            {m.no_access_sign_out()}
          </Button>
        </div>
      </div>
    </div>
  );
}
