// PROTOTYPE (wayfinder #1095): shared bits for the Kids setup screens. Never merge.
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  ChevronLeft,
  ChevronRight,
  Map as MapIcon,
  RotateCcw,
} from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { ScreenMap } from './screen-map';
import { resetTo, update, useProto } from './store';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

interface KidsLinkProps {
  tela: string;
  id?: string;
  className?: string;
  children: ReactNode;
}

interface NumberFieldProps {
  id: string;
  label: string;
  hint?: string;
  value: number | null;
  unit: string;
  onChange: (value: number | null) => void;
}

interface SwitchRowProps {
  label: string;
  hint: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

interface QrPoint {
  x: number;
  y: number;
}

interface QrProps {
  seed?: number;
  className?: string;
}

export type KidsVariant = 'A' | 'B' | 'C';
export type PointForm = 'dialogo' | 'pagina';

export interface KidsSearch {
  v: KidsVariant;
  f: PointForm;
  tela: string;
  id?: string;
}

export const VARIANT_NAMES: Record<KidsVariant, string> = {
  A: 'Painel + abas',
  B: 'Menu lateral',
  C: 'Passo a passo',
};

export function useKidsNav() {
  const search = useSearch({ strict: false }) as Partial<KidsSearch>;
  const navigate = useNavigate();
  const current: KidsSearch = {
    v: search.v ?? 'A',
    f: search.f ?? 'dialogo',
    tela: search.tela ?? 'inicio',
    id: search.id,
  };
  const go = (next: Partial<KidsSearch>) =>
    navigate({
      to: '/app/kids',
      search: { ...current, id: undefined, ...next },
    });
  return { ...current, go };
}

/** Link into the Kids area keeping the prototype's variant choices. */
export function KidsLink({ tela, id, className, children }: KidsLinkProps) {
  const { v, f } = useKidsNav();
  return (
    <Link
      to="/app/kids"
      search={{ v, f, tela, id }}
      className={cn(
        'rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {children}
    </Link>
  );
}

export function NumberField({
  id,
  label,
  hint,
  value,
  unit,
  onChange,
}: NumberFieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="numeric"
          className="w-20 tabular-nums"
          value={value ?? ''}
          onChange={(e) =>
            onChange(e.target.value === '' ? null : Number(e.target.value) || 0)
          }
        />
        <span className="text-muted-foreground text-sm">{unit}</span>
      </div>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

export function SwitchRow({ label, hint, checked, onChange }: SwitchRowProps) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border p-3">
      <span className="min-w-0">
        <span className="block font-medium text-sm">{label}</span>
        <span className="block font-normal text-muted-foreground text-sm">
          {hint}
        </span>
      </span>
      <Switch aria-label={label} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

/** A drawing that looks like a QR. It encodes nothing. */
export function Qr({ seed = 23, className }: QrProps) {
  const size = 25;
  const finder = ({ x, y }: QrPoint) =>
    [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  const finderOn = ({ x, y }: QrPoint) => {
    const [fx, fy] =
      x < 7 && y < 7 ? [0, 0] : x >= size - 7 ? [size - 7, 0] : [0, size - 7];
    const dx = x - fx;
    const dy = y - fy;
    const ring = Math.min(dx, dy, 6 - dx, 6 - dy);
    return ring !== 1;
  };
  let d = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const on = finder({ x, y })
        ? finderOn({ x, y })
        : ((x * 7 + y * 13 + seed) * (x + 3) * (y + 5)) % 7 < 3;
      if (on) d += `M${x} ${y}h1v1h-1z`;
    }
  return (
    <svg
      viewBox={`-1 -1 ${size + 2} ${size + 2}`}
      className={cn('bg-white text-black', className)}
      role="img"
      aria-label="QR de exemplo"
    >
      <path d={d} fill="currentColor" />
    </svg>
  );
}

/** Floating prototype controls. Visually not part of the design. */
export function ProtoBar() {
  const { v, f, go } = useKidsNav();
  const s = useProto();
  const [mapOpen, setMapOpen] = useState(false);
  const onKidsArea =
    typeof window !== 'undefined' && window.location.pathname === '/app/kids';
  const order: KidsVariant[] = ['A', 'B', 'C'];
  const step = (by: number) =>
    go({ v: order[(order.indexOf(v) + by + 3) % 3] });

  // biome-ignore lint/correctness/useExhaustiveDependencies: prototype
  useEffect(() => {
    if (!onKidsArea) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, [contenteditable], [role=dialog]'))
        return;
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [v, f, onKidsArea]);

  if (import.meta.env.PROD) return null;
  return (
    <div
      role="toolbar"
      aria-label="Controles do protótipo"
      className="dark fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-xl bg-neutral-950 px-2 py-1.5 text-white text-xs shadow-xl ring-1 ring-white/15 max-md:bottom-20"
    >
      <span className="px-1 font-semibold text-amber-300">Protótipo</span>
      {mapOpen ? <ScreenMap onClose={() => setMapOpen(false)} /> : null}
      <button
        type="button"
        aria-expanded={mapOpen}
        className="flex items-center gap-1 rounded-md bg-white/10 px-2 py-1.5 hover:bg-white/20"
        onClick={() => setMapOpen(!mapOpen)}
      >
        <MapIcon className="size-3.5" /> Telas
      </button>
      <span className="mx-1 h-5 w-px bg-white/20" />
      {onKidsArea ? (
        <>
          <button
            type="button"
            aria-label="Variante anterior"
            className="grid size-8 place-items-center rounded-md hover:bg-white/10"
            onClick={() => step(-1)}
          >
            <ChevronLeft className="size-4" />
          </button>
          <span className="min-w-32 text-center tabular-nums">
            {v} · {VARIANT_NAMES[v]}
          </span>
          <button
            type="button"
            aria-label="Próxima variante"
            className="grid size-8 place-items-center rounded-md hover:bg-white/10"
            onClick={() => step(1)}
          >
            <ChevronRight className="size-4" />
          </button>
          <span className="mx-1 h-5 w-px bg-white/20" />
          <button
            type="button"
            className="rounded-md px-2 py-1.5 hover:bg-white/10"
            onClick={() => go({ f: f === 'dialogo' ? 'pagina' : 'dialogo' })}
          >
            Ponto em {f === 'dialogo' ? 'diálogo' : 'página'}
          </button>
          <span className="mx-1 h-5 w-px bg-white/20" />
        </>
      ) : null}
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the Switch inside is the control */}
      <label className="flex items-center gap-2 rounded-md px-2 py-1">
        Culto em andamento
        <Switch
          checked={s.serviceRunning}
          onCheckedChange={(serviceRunning) =>
            update(() => ({ serviceRunning }))
          }
        />
      </label>
      <span className="mx-1 h-5 w-px bg-white/20" />
      <button
        type="button"
        className="flex items-center gap-1 rounded-md px-2 py-1.5 hover:bg-white/10"
        onClick={() =>
          resetTo(Object.keys(s.checkinMinistries).length ? 'empty' : 'seeded')
        }
      >
        <RotateCcw className="size-3.5" />
        {Object.keys(s.checkinMinistries).length
          ? 'Igreja nova'
          : 'Dados de exemplo'}
      </button>
    </div>
  );
}
