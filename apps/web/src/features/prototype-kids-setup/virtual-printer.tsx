// PROTOTYPE (wayfinder #1095): the Virtual printer page a point's device keeps open (S6). Never merge.
import { useSearch } from '@tanstack/react-router';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { Qr } from './kit';
import { roomName, useProto } from './store';
import { Button } from '@/components/ui/button';

interface TagLabelProps {
  tag: Tag;
}

interface Tag {
  id: number;
  kind: 'child' | 'guardian';
  child: string;
  guardian: string;
  code: string;
  care: string[];
  printed: boolean;
}

interface PrinterSearch {
  ponto?: string;
}

const SAMPLE = [
  { child: 'Ana Souza', guardian: 'Juliana Souza', care: ['Alergia'] },
  { child: 'Elisa Costa', guardian: 'Thiago Costa', care: [] },
  { child: 'Bento Oliveira', guardian: 'Carla Oliveira', care: [] },
];

export function VirtualPrinter() {
  const { ponto } = useSearch({ strict: false }) as PrinterSearch;
  const s = useProto();
  const point = s.points.find((p) => p.id === ponto) ?? s.points[0];
  const [tags, setTags] = useState<Tag[]>([]);
  const [n, setN] = useState(0);

  const simulate = () => {
    const sample = SAMPLE[n % SAMPLE.length];
    const code = String(4100 + n * 37).slice(-4);
    const withGuardian = n % 2 === 1; // every other one stands in for a Guardian without the app
    setTags((t) => [
      { id: n * 2, kind: 'child', code, printed: false, ...sample },
      ...(withGuardian
        ? [
            {
              id: n * 2 + 1,
              kind: 'guardian' as const,
              code,
              printed: false,
              ...sample,
            },
          ]
        : []),
      ...t,
    ]);
    setN(n + 1);
  };
  const print = (id: number) => {
    setTags((t) => t.map((x) => (x.id === id ? { ...x, printed: true } : x)));
    window.print();
  };

  if (!point) return <p className="p-8">Este ponto não está mais ativo.</p>;
  return (
    <div className="min-h-dvh bg-background">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b bg-sidebar px-6 py-3 print:hidden">
        <div>
          <h1 className="font-semibold text-xl">
            Impressora virtual · {point.name}
          </h1>
          <p className="text-muted-foreground text-sm">
            Deixe esta página aberta. As etiquetas dos check-ins de{' '}
            {point.roomIds.map((id) => roomName({ s, id })).join(', ')} aparecem
            aqui.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-2 text-green-700 text-sm dark:text-green-400">
            <span className="size-2 rounded-full bg-green-600" /> Recebendo
            etiquetas
          </span>
          <Button type="button" variant="outline" size="sm" onClick={simulate}>
            Simular um check-in
          </Button>
        </div>
      </header>
      <main className="space-y-6 p-6">
        {tags.length === 0 ? (
          <p className="text-muted-foreground">
            Nenhuma etiqueta ainda. Quando alguém fizer check-in neste ponto, a
            etiqueta aparece aqui para imprimir.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-6">
            {tags.map((t) => (
              <li key={t.id} className="space-y-2">
                <TagLabel tag={t} />
                <Button
                  type="button"
                  size="sm"
                  variant={t.printed ? 'outline' : 'default'}
                  className="w-full print:hidden"
                  onClick={() => print(t.id)}
                >
                  <Printer /> {t.printed ? 'Imprimir de novo' : 'Imprimir'}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-muted-foreground text-xs print:hidden">
          Imprimir abre o diálogo do navegador; escolha a impressora deste
          aparelho. Quando o módulo de impressão chegar, o ponto troca a saída
          para uma impressora de etiquetas e esta página deixa de ser
          necessária.
        </p>
      </main>
    </div>
  );
}

/** 62 x 100 mm, drawn at label size on screen. */
function TagLabel({ tag }: TagLabelProps) {
  return (
    <div
      className="flex flex-col justify-between bg-white p-3 text-neutral-900 ring-1 ring-black/15"
      style={{ width: '100mm', height: '62mm' }}
    >
      {tag.kind === 'child' ? (
        <>
          <div>
            <p className="font-bold text-2xl leading-tight">{tag.child}</p>
            <p className="text-sm">Resp.: {tag.guardian}</p>
          </div>
          <div className="flex items-end justify-between">
            <p className="text-sm">{tag.care.join(' · ')}</p>
            <p className="font-bold font-mono text-3xl tabular-nums">
              {tag.code}
            </p>
          </div>
        </>
      ) : (
        <>
          <p className="font-semibold text-sm">Etiqueta do responsável</p>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm">Retirada de {tag.child}</p>
              <p className="font-bold font-mono text-4xl tabular-nums">
                {tag.code}
              </p>
            </div>
            <div className="text-center">
              <Qr seed={tag.id} className="w-20" />
              <p className="text-[0.55rem]">Crie sua conta</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
