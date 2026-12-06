import { m } from '@church/i18n/messages';
import { Link } from '@tanstack/react-router';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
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
import { authClient } from '@/lib/auth-client';
import { useSignOut } from '@/shared/hooks/use-sign-out';
import { formatVolunteerInitials } from '@/utils/format-volunteer-initials';

export default function UserMenu() {
  const { data: session, isPending } = authClient.useSession();
  const signOut = useSignOut();

  if (isPending) {
    return (
      <Pending label={m.shell_account_loading()}>
        <Skeleton className="h-9 w-24" />
      </Pending>
    );
  }

  if (!session) {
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
            aria-label={m.user_menu_account_label({ name: session.user.name })}
            className="radius-icon flex h-9 w-9 shrink-0 items-center justify-center transition-opacity hover:opacity-80"
          />
        }
      >
        <Avatar className="size-9 rounded-md after:rounded-md">
          <AvatarFallback className="rounded-md bg-primary/12 font-medium text-primary">
            {formatVolunteerInitials({ volunteerName: session.user.name })}
          </AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 bg-card">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 py-2">
            <span className="font-semibold text-foreground text-sm">
              {session.user.name}
            </span>
            <span className="font-normal text-muted-foreground text-xs">
              {session.user.email}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => signOut({ to: '/' })}
          >
            {m.user_menu_sign_out()}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
