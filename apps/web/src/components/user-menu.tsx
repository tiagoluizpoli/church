import { m } from '@church/i18n/messages';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ChevronUp, UserRound } from 'lucide-react';
import { useRef } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { accountPhotoQuery } from '@/shared/utils/account-photo-query';
import { sessionQuery } from '@/shared/utils/entry-gate-cache';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

interface UserMenuProps {
  /** A whole row with the person's name, for the foot of the phone menu. */
  wide?: boolean;
}

export default function UserMenu({ wide = false }: UserMenuProps) {
  // The entry gate's own read: the shell never asks the server for the session again.
  const { data: session, isPending } = useQuery(sessionQuery());
  const signOut = useSignOut();
  const user = session?.data?.user;
  const { data: photo } = useQuery({
    ...accountPhotoQuery({ userId: user?.id ?? '' }),
    enabled: Boolean(user),
  });
  const photoUrl = photo?.photoUrl ?? null;
  // In the phone drawer the menu has to open inside it, or its focus trap keeps the menu out of reach.
  const menuHome = useRef<HTMLSpanElement>(null);

  if (isPending) {
    return (
      <Pending label={m.shell_account_loading()}>
        <Skeleton className="h-9 w-24" />
      </Pending>
    );
  }

  if (!user) {
    return (
      <Link to="/login">
        <Button variant="outline">{m.user_menu_sign_in()}</Button>
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={m.user_menu_account_label({ name: user.name })}
            className={
              wide
                ? 'radius-surface flex min-h-11 min-w-0 flex-1 items-center gap-3 px-1.5 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                : 'radius-icon flex h-11 w-11 shrink-0 items-center justify-center transition-opacity hover:opacity-80 md:h-9 md:w-9'
            }
          />
        }
      >
        <Avatar className="size-9">
          {/* Decorative: the trigger's label already names the person. Always
              mounted: unmounted, it would leave the root "loaded" and hide the
              initials once the photo goes (sign-out, removal). */}
          <AvatarImage src={photoUrl ?? undefined} alt="" />
          <AvatarFallback className="bg-primary/12 font-medium text-primary">
            {formatVolunteerInitials({ volunteerName: user.name })}
          </AvatarFallback>
        </Avatar>
        {wide ? (
          <>
            <span className="min-w-0 flex-1 truncate font-medium text-sm">
              {user.name}
            </span>
            <ChevronUp
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </>
        ) : null}
      </DropdownMenuTrigger>
      {wide ? <span ref={menuHome} className="contents" /> : null}
      <DropdownMenuContent
        container={wide ? menuHome : undefined}
        align={wide ? 'start' : 'end'}
        className="w-72 bg-card"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
            <span className="font-semibold text-foreground text-sm">
              {user.name}
            </span>
            <span className="font-normal text-muted-foreground text-xs">
              {user.email}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className={wide ? 'min-h-11' : 'min-h-11 md:min-h-0'}
            render={<Link to="/app/account" />}
          >
            <UserRound />
            {m.account_page_title()}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            className={wide ? 'min-h-11' : undefined}
            onClick={() => signOut({ to: '/' })}
          >
            {m.user_menu_sign_out()}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
