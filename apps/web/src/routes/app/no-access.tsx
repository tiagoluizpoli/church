import { m } from '@church/i18n/messages';
import { createFileRoute, Link } from '@tanstack/react-router';
import { LogOut, UserRound } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FullScreenFallback } from '@/shared/components/full-screen-fallback';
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
  const { session } = Route.useRouteContext();
  const email = session.data?.user.email;

  return (
    <main>
      <FullScreenFallback
        title={m.no_access_title()}
        description={
          removedFrom
            ? m.no_access_removed_from({ churchName: removedFrom })
            : m.no_access_generic_body()
        }
      >
        {email ? (
          <p className="wrap-anywhere text-muted-foreground">
            {m.no_access_signed_in_as({ email })}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-center gap-2">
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
      </FullScreenFallback>
    </main>
  );
}
