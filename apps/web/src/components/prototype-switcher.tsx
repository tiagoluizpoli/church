// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { PrototypeSwitcherProps } from '@/components/prototype-switcher.types';

/** Reads `?variant=` and `?state=`; the first option is the default. */
export function usePrototypeParams({
  variants,
  states = [],
}: PrototypeSwitcherProps) {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate();
  const variant =
    typeof search.variant === 'string' ? search.variant : variants[0].key;
  const state =
    typeof search.state === 'string' ? search.state : (states[0]?.key ?? '');
  const set = (patch: Record<string, string>) =>
    void navigate({
      to: '.',
      search: ((previous: Record<string, unknown>) => ({
        ...previous,
        ...patch,
      })) as never,
      replace: true,
    });
  return { variant, state, set };
}

export function PrototypeSwitcher({
  variants,
  states = [],
  extras = [],
}: PrototypeSwitcherProps) {
  const { variant, state, set } = usePrototypeParams({ variants, states });
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const index = Math.max(
    0,
    variants.findIndex(({ key }) => key === variant),
  );
  const step = (delta: number) =>
    set({
      variant:
        variants[(index + delta + variants.length) % variants.length].key,
    });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]'))
        return;
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!import.meta.env.DEV) return null;
  // Portalled: inside the header a fixed bar was trapped by the header's own containing block.
  return createPortal(
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900 px-2 py-1.5 text-sm text-white shadow-2xl ring-2 ring-fuchsia-500">
      <button
        type="button"
        className="rounded-full p-1 hover:bg-white/15"
        onClick={() => step(-1)}
        aria-label="Variante anterior"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-44 text-center font-medium">
        {variants[index].key} · {variants[index].name}
      </span>
      <button
        type="button"
        className="rounded-full p-1 hover:bg-white/15"
        onClick={() => step(1)}
        aria-label="Próxima variante"
      >
        <ChevronRight className="size-4" />
      </button>
      {states.length ? (
        <select
          className="ml-1 rounded-full bg-white/10 px-2 py-1 text-white"
          value={state}
          onChange={(event) => set({ state: event.target.value })}
        >
          {states.map(({ key, name }) => (
            <option key={key} value={key} className="text-black">
              {name}
            </option>
          ))}
        </select>
      ) : null}
      {extras.map(({ param, options }) => (
        <select
          key={param}
          className="ml-1 rounded-full bg-white/10 px-2 py-1 text-white"
          value={
            typeof search[param] === 'string'
              ? (search[param] as string)
              : options[0].key
          }
          onChange={(event) => set({ [param]: event.target.value })}
        >
          {options.map(({ key, name }) => (
            <option key={key} value={key} className="text-black">
              {name}
            </option>
          ))}
        </select>
      ))}
    </div>,
    document.body,
  );
}
