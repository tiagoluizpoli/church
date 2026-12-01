// PROTOTYPE (wayfinder #1095): shared bits for the Kids setup screens. Never merge.
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { Copy, Download, Link2, Map as MapIcon, RotateCcw } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ScreenMap } from './screen-map';
import { resetTo, update, useProto } from './store';
import { Button } from '@/components/ui/button';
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
  seed?: number | string;
  logo?: boolean;
  className?: string;
}

interface QrPanelProps {
  seed: string;
  address: string;
  pending?: boolean;
  note?: string;
}

interface DownloadInput {
  url: string;
  name: string;
}

export type KidsVariant = 'A' | 'B' | 'C';
export type PointForm = 'dialogo' | 'pagina';

export interface KidsSearch {
  v: KidsVariant;
  f: PointForm;
  tela: string;
  id?: string;
}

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

/** A drawing that looks like a QR. It encodes nothing; the same seed always draws the same code. */
export function Qr({ seed = 23, logo = false, className }: QrProps) {
  const size = 25;
  const n =
    typeof seed === 'number'
      ? seed
      : [...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 997, 7);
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
  const inLogo = ({ x, y }: QrPoint) =>
    logo && x >= 9 && x <= 15 && y >= 9 && y <= 15;
  let d = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if (inLogo({ x, y })) continue;
      const on = finder({ x, y })
        ? finderOn({ x, y })
        : ((x * 7 + y * 13 + n) * (x + 3) * (y + 5)) % 7 < 3;
      if (on) d += `M${x} ${y}h1v1h-1z`;
    }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`-1 -1 ${size + 2} ${size + 2}`}
      className={cn('bg-white text-black', className)}
      role="img"
      aria-label="QR de exemplo"
    >
      <rect x="-1" y="-1" width={size + 2} height={size + 2} fill="white" />
      <path d={d} fill="currentColor" />
      {logo ? (
        <g>
          <rect x="9.5" y="9.5" width="6" height="6" rx="1.2" fill="#0f766e" />
          <text
            x="12.5"
            y="13.6"
            textAnchor="middle"
            fontSize="3"
            fontWeight="700"
            fill="white"
            fontFamily="sans-serif"
          >
            IS
          </text>
        </g>
      ) : null}
    </svg>
  );
}

/** The raw QR with its downloads: churches build their own slides, banners and posters from it. */
export function QrPanel({
  seed,
  address,
  pending = false,
  note,
}: QrPanelProps) {
  const [logo, setLogo] = useState(false);
  const [copied, setCopied] = useState('');
  const svg = () =>
    document.querySelector(`[data-qr="${seed}"] svg`)?.outerHTML ?? '';
  const save = (kind: 'svg' | 'png' | 'jpeg') => {
    const blob = new Blob([svg()], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const name = `qr-${seed}.${kind === 'jpeg' ? 'jpg' : kind}`;
    if (kind === 'svg') return download({ url, name });
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = 1024;
      const g = c.getContext('2d');
      if (!g) return;
      g.fillStyle = 'white';
      g.fillRect(0, 0, 1024, 1024);
      g.drawImage(img, 0, 0, 1024, 1024);
      download({ url: c.toDataURL(`image/${kind}`), name });
    };
    img.src = url;
  };
  if (pending)
    return (
      <aside className="surface-subtle radius-surface space-y-2 p-4 text-sm">
        <p className="font-medium">QR do ponto</p>
        <p className="text-muted-foreground">
          O QR é criado quando você salvar o ponto, e depois não muda mais.
        </p>
      </aside>
    );
  return (
    <aside className="surface-subtle radius-surface space-y-3 p-4">
      <p className="font-medium text-sm">QR do ponto</p>
      <div data-qr={seed} className="mx-auto w-44">
        <Qr seed={seed} logo={logo} className="w-full" />
      </div>
      <p className="break-all text-center font-mono text-muted-foreground text-xs">
        {address}
      </p>
      {/* biome-ignore lint/a11y/noLabelWithoutControl: the Switch inside is the control */}
      <label className="flex items-center justify-between gap-2 text-sm">
        Com o logo da igreja
        <Switch checked={logo} onCheckedChange={setLogo} />
      </label>
      <div className="grid grid-cols-3 gap-1.5">
        {(['svg', 'png', 'jpeg'] as const).map((kind) => (
          <Button
            key={kind}
            type="button"
            variant="outline"
            size="sm"
            onClick={() => save(kind)}
          >
            <Download /> {kind.toUpperCase()}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard?.writeText(svg());
            setCopied('imagem');
          }}
        >
          <Copy /> {copied === 'imagem' ? 'Copiado' : 'Copiar QR'}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard?.writeText(`https://${address}`);
            setCopied('link');
          }}
        >
          <Link2 /> {copied === 'link' ? 'Copiado' : 'Copiar link'}
        </Button>
      </div>
      {note ? <p className="text-muted-foreground text-xs">{note}</p> : null}
    </aside>
  );
}

function download({ url, name }: DownloadInput) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
}

/** Floating prototype controls. Visually not part of the design. */
export function ProtoBar() {
  const s = useProto();
  const [mapOpen, setMapOpen] = useState(false);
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
