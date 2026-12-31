import { Link } from '@tanstack/react-router';
import { Check } from 'lucide-react';
import type {
  ModuleResultsProps,
  ResultNameProps,
} from '@/features/core/church-settings/components/module-results.types';
import { MODULE_TEXTS } from '@/features/core/church-settings/components/module-texts';
import type { ModuleResult } from '@/features/core/church-settings/components/module-texts.types';
import { cn } from '@/lib/utils';
import { ToneChip } from '@/shared/components/tone-chip';
import { useCallerCapabilities } from '@/shared/hooks/use-caller-capabilities';

/** Past this many Modules a cell has room only for the names. */
const MOST_WITH_ENTRIES = 3;

/** A screen's name; an off Module has none to open, and only who has it in the menu gets the way in. */
export function ResultName({
  isOn,
  result: { to, permission, screen },
  className,
}: ResultNameProps) {
  // The route already asks; a name for each screen must not ask again.
  const { access } = useCallerCapabilities({ onlyWatches: true });
  return isOn && access.heldAnywhere({ permission }) !== null ? (
    <Link
      to={to}
      className={cn(
        'font-semibold text-primary underline underline-offset-4',
        className,
      )}
    >
      {screen()}
    </Link>
  ) : (
    <span className="font-semibold">{screen()}</span>
  );
}

/**
 * What a Module gives, inside its cell. Up to three Modules, its entries share
 * the height the side column leaves; past that, one line of names where it fits.
 */
export function ModuleResults({
  item: { module, isOn },
  count,
}: ModuleResultsProps) {
  const results: ModuleResult[] = MODULE_TEXTS[module].results;
  if (results.length === 0) return null;
  if (count > MOST_WITH_ENTRIES) {
    return (
      <ul className="@min-[54rem]:flex hidden flex-wrap gap-x-4 gap-y-1">
        {results.map((result) => (
          <li key={result.to} className="flex items-center gap-1.5">
            <Check aria-hidden className="size-3.5 text-muted-foreground" />
            <ResultName isOn={isOn} result={result} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul
      className={cn(
        'flex-1 auto-rows-fr divide-y border-t',
        count === 1 && 'grid',
        count === 2 && '@min-[36rem]:grid hidden',
        count === 3 && '@min-[54rem]:grid hidden',
      )}
    >
      {results.map((result) => (
        <li key={result.to} className="relative flex items-center gap-3 py-2.5">
          <ToneChip icon={result.icon} tone={result.tone} />
          <div>
            {/* The whole row opens the screen: a target for a finger. */}
            <ResultName
              isOn={isOn}
              result={result}
              className="after:absolute after:inset-0"
            />
            <p className="text-pretty text-muted-foreground">{result.text()}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
