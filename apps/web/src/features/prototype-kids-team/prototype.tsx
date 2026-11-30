// PROTOTYPE (wayfinder #1094). Volunteer and leader service-day screens as decided (one version
// per screen, ?tela=). Fake data. The decisions live on issue #1094.
import { useNavigate, useSearch } from '@tanstack/react-router';
import { SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { DESK } from './desk';
import type { Area } from './kit';
import { LEADER } from './leader';
import { ROOM } from './room';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { cn } from '@/lib/utils';

const AREAS: Area[] = [ROOM, DESK, LEADER];

export function TeamPrototype() {
  const { tela, v } = useSearch({ from: '/prototype/kids-equipe' });
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const set = (next: { tela?: string }) =>
    navigate({ to: '/prototype/kids-equipe', search: { tela, v, ...next } });
  const area =
    AREAS.find((a) => a.screens.some(([id]) => id === tela)) ?? AREAS[0];
  const [, , Screen, wide] =
    area.screens.find(([id]) => id === tela) ?? area.screens[0];

  return (
    <div className="flex h-dvh flex-col items-center">
      <nav
        aria-label="Controles do protótipo"
        className="flex w-full shrink-0 items-center gap-1 bg-black px-2 py-1 text-white text-xs"
      >
        <select
          aria-label="Tela"
          className="h-9 min-w-0 flex-1 bg-neutral-800 px-1"
          value={tela}
          onChange={(e) => set({ tela: e.target.value })}
          data-slot="select"
        >
          {AREAS.map((a) => (
            <optgroup key={a.group} label={a.group}>
              {a.screens.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          className="grid size-9 place-items-center"
          aria-label="Tema claro ou escuro"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        >
          <SunMoon className="size-5" />
        </button>
      </nav>
      <div
        className={cn(
          'flex min-h-0 w-full flex-1 flex-col border-x bg-background',
          wide ? 'max-w-[1280px]' : 'max-w-[430px]',
        )}
      >
        <FormControlSizeProvider size={wide ? 'default' : 'touch'}>
          <div key={`${tela}-${v}`} className="flex min-h-0 flex-1 flex-col">
            <Screen v={v} />
          </div>
        </FormControlSizeProvider>
      </div>
    </div>
  );
}
