import { m } from '@church/i18n/messages';
import { Check, LayoutGrid } from 'lucide-react';
import { type ReactElement, type ReactNode, useEffect } from 'react';
import { toast } from 'sonner';
import { ChurchLogoTile } from '@/components/church-logo-tile';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ListActiveChurchOptions200ChurchesItem } from '@/infrastructure/api/churchAPI.schemas';
import { ChurchOpeningScreen } from '@/shared/components/church-opening-screen';
import { useChooseChurch } from '@/shared/hooks/use-choose-church';

interface ChurchSwitcherMenuProps {
  churches: ListActiveChurchOptions200ChurchesItem[];
  currentChurchId: string | null;
  /** Where the app reloads to after a switch; the switch policy may fall back to Home. */
  destination: string;
  /** The element that opens the menu; `children` fill it. */
  trigger: ReactElement;
  children: ReactNode;
  side?: 'bottom' | 'right';
  onShowAll: () => void;
}

/** The quick switch: the User's Churches one click away from the sidebar head. */
export function ChurchSwitcherMenu({
  churches,
  currentChurchId,
  destination,
  trigger,
  children,
  side = 'bottom',
  onShowAll,
}: ChurchSwitcherMenuProps) {
  const chooseChurch = useChooseChurch({ destination });
  // The menu has closed by now, so a failed switch is said where it shows,
  // once the opening screen is down and the app can be reached again.
  const hasFailed = chooseChurch.isError && !chooseChurch.opening;
  useEffect(() => {
    if (hasFailed) toast.error(m.select_church_switch_error());
  }, [hasFailed]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger}>{children}</DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          side={side}
          sideOffset={side === 'right' ? 8 : 4}
          className="w-64 bg-card p-1"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel className="px-2 pt-1.5 pb-1 font-medium text-muted-foreground text-xs">
              {m.nav_church_menu_label()}
            </DropdownMenuLabel>
            {churches.map((church) => {
              const isCurrent = church.churchId === currentChurchId;
              return (
                <DropdownMenuItem
                  key={church.churchId}
                  data-testid={`church-menu-option-${church.churchId}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  disabled={chooseChurch.isPending}
                  onClick={(event) => {
                    if (!isCurrent) {
                      chooseChurch.choose({
                        church,
                        source: event.currentTarget,
                      });
                    }
                  }}
                  className="min-h-11 gap-2.5 px-2 py-1 text-sm md:min-h-10"
                >
                  {/* A fixed slot, so names line up whatever each logo's shape. */}
                  <span className="flex w-9 shrink-0 justify-center">
                    <ChurchLogoTile
                      name={church.name}
                      logoUrl={church.logoUrl ?? null}
                      size="chip"
                      decorative
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className="block truncate font-medium leading-5"
                      title={church.name}
                    >
                      {church.name}
                    </span>
                    {church.locality ? (
                      <span className="block truncate text-muted-foreground text-xs leading-4">
                        {church.locality}
                      </span>
                    ) : null}
                  </span>
                  {isCurrent ? (
                    <Check className="text-primary" aria-hidden="true" />
                  ) : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={onShowAll}
            className="min-h-11 gap-2.5 px-2 text-sm md:min-h-9"
          >
            <span className="flex w-9 shrink-0 items-center justify-center">
              <LayoutGrid className="text-muted-foreground" />
            </span>
            {m.nav_church_menu_all()}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {chooseChurch.opening ? (
        <ChurchOpeningScreen
          church={chooseChurch.opening}
          stalled={chooseChurch.stalled}
          onGiveUp={chooseChurch.giveUp}
        />
      ) : null}
    </>
  );
}
