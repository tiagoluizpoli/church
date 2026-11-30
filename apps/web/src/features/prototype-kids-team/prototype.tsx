// PROTOTYPE (wayfinder #1094). Volunteer and leader service-day screens. Each area has three
// variants of its core screens (?v=A|B|C) and single screens for the rest (?tela=). Fake data.
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, SunMoon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import { DESK } from './desk';
import type { Area, VariantKey } from './kit';
import { LEADER } from './leader';
import { ROOM } from './room';
import { FormControlSizeProvider } from '@/components/ui/form-control-size';
import { cn } from '@/lib/utils';

const AREAS: Area[] = [ROOM, DESK, LEADER];
const KEYS: VariantKey[] = ['A', 'B', 'C'];

export function TeamPrototype() {
  const { tela, v } = useSearch({ from: '/prototype/kids-equipe' });
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const set = (next: { tela?: string; v?: VariantKey }) =>
    navigate({ to: '/prototype/kids-equipe', search: { tela, v, ...next } });
  const cycle = (step: number) =>
    set({ v: KEYS[(KEYS.indexOf(v) + step + KEYS.length) % KEYS.length] });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest(
          'input, textarea, select, [contenteditable]',
        )
      )
        return;
      if (e.key === 'ArrowLeft') cycle(-1);
      if (e.key === 'ArrowRight') cycle(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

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
        <button
          type="button"
          className="grid size-9 place-items-center"
          aria-label="Variante anterior"
          onClick={() => cycle(-1)}
        >
          <ChevronLeft className="size-5" />
        </button>
        <span className="w-36 text-center">
          {v} · {area.variants[v]}
        </span>
        <button
          type="button"
          className="grid size-9 place-items-center"
          aria-label="Próxima variante"
          onClick={() => cycle(1)}
        >
          <ChevronRight className="size-5" />
        </button>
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
