// PROTOTYPE (wayfinder #1095): Check-in points list, the point dialog with its fixed QR, and the poster. Never merge.
import { Plus, Printer } from 'lucide-react';
import { useState } from 'react';
import { KidsLink, Qr, QrPanel } from './kit';
import {
  type ProtoPoint,
  type ProtoState,
  roomName,
  update,
  useProto,
} from './store';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

interface PointActionsProps {
  point: ProtoPoint;
  onEdit: () => void;
}

interface ToggleRoomInput {
  id: string;
  on: boolean;
}

interface PointFieldsProps {
  s: ProtoState;
  draft: ProtoPoint;
  setDraft: (p: ProtoPoint) => void;
}

interface ArchiveBlockProps {
  name: string;
  onArchive: () => void;
}

interface PointDialogProps {
  point: ProtoPoint;
  onClose: () => void;
}

interface PosterSheetProps {
  name: string;
  small?: boolean;
}

interface PointsTableProps {
  flat?: boolean;
}

interface RoomOrderProps {
  s: ProtoState;
  point: ProtoPoint;
}

interface OutputLabelProps {
  point: ProtoPoint;
}

interface PosterScreenProps {
  id?: string;
}

let nextId = 0;
const blank = (): ProtoPoint => ({
  id: `p-new-${nextId++}`,
  name: '',
  roomIds: [],
  output: 'virtual',
  archived: false,
});

export function PointsTable({ flat = false }: PointsTableProps) {
  const s = useProto();
  const [editing, setEditing] = useState<ProtoPoint | null>(null);
  const open = (p: ProtoPoint) => setEditing(p);
  const live = s.points.filter((p) => !p.archived);

  return (
    <section
      className={flat ? 'space-y-4 pt-2' : 'surface-panel space-y-4 p-4'}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={cn('workspace-section-header', flat && 'sr-only')}>
          <h2 className="font-semibold text-lg">Pontos de check-in</h2>
          <p className="workspace-section-description">
            Onde o responsável lê o QR para fazer o check-in. Cada ponto atende
            algumas salas e manda as etiquetas para uma saída.
          </p>
        </div>
        <Button type="button" onClick={() => open(blank())}>
          <Plus /> Novo ponto
        </Button>
      </div>
      <DataTable<ProtoPoint>
        aria-label="Pontos de check-in"
        columns={[
          { id: 'name', name: 'Ponto', isRowHeader: true },
          { id: 'rooms', name: 'Salas' },
          { id: 'output', name: 'Etiquetas' },
          { id: 'actions', name: 'Ações' },
        ]}
        items={live}
        rowId={({ item }) => item.id}
        dependencies={[s]}
        renderCell={({ item, column }) => {
          if (column.id === 'name')
            return <span className="font-medium">{item.name}</span>;
          if (column.id === 'rooms') return <RoomOrder s={s} point={item} />;
          if (column.id === 'output') return <OutputLabel point={item} />;
          return null;
        }}
        rowActions={({ item }) => (
          <PointActions point={item} onEdit={() => open(item)} />
        )}
        renderMobileCard={({ item }) => (
          <div className="surface-subtle workspace-panel space-y-2">
            <p className="font-medium">{item.name}</p>
            <RoomOrder s={s} point={item} />
            <PointActions point={item} onEdit={() => open(item)} />
          </div>
        )}
        emptyContent={
          <p className="text-muted-foreground text-sm" role="status">
            Nenhum ponto ainda. Crie um para cada lugar onde as famílias chegam.
          </p>
        }
      />
      {editing ? (
        <PointDialog point={editing} onClose={() => setEditing(null)} />
      ) : null}
    </section>
  );
}

function RoomOrder({ s, point }: RoomOrderProps) {
  return (
    <span className="truncate">
      {point.roomIds.map((id, i) => (
        <span key={id}>
          {i ? ', ' : null}
          {roomName({ s, id })}
        </span>
      ))}
    </span>
  );
}

function OutputLabel({ point }: OutputLabelProps) {
  return point.output === 'virtual' ? (
    <Badge variant="secondary">Impressora virtual</Badge>
  ) : (
    <Badge variant="outline">Impressora de etiquetas</Badge>
  );
}

function PointActions({ point, onEdit }: PointActionsProps) {
  return (
    <div className="flex w-full justify-end gap-2">
      <Button type="button" variant="outline" size="sm" onClick={onEdit}>
        Editar
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        nativeButton={false}
        render={
          // biome-ignore lint/a11y/useAnchorContent: children come from Button
          <a
            href={`/prototype/kids-impressora?ponto=${point.id}`}
            target="_blank"
            rel="noreferrer"
          />
        }
      >
        <Printer /> Impressora virtual
      </Button>
      <KidsLink tela="cartaz" id={point.id} className="self-center text-xs">
        Cartaz
      </KidsLink>
    </div>
  );
}

function usePointDraft(point: ProtoPoint) {
  const s = useProto();
  const [draft, setDraft] = useState(point);
  const isNew = !s.points.some((p) => p.id === point.id);
  const save = () =>
    update((st) => ({
      points: isNew
        ? [...st.points, draft]
        : st.points.map((p) => (p.id === draft.id ? draft : p)),
    }));
  const archive = () =>
    update((st) => ({
      points: st.points.map((p) =>
        p.id === point.id ? { ...p, archived: true } : p,
      ),
    }));
  return { s, draft, setDraft, isNew, save, archive };
}

function PointFields({ s, draft, setDraft }: PointFieldsProps) {
  const toggle = ({ id, on }: ToggleRoomInput) =>
    setDraft({
      ...draft,
      roomIds: on
        ? [...draft.roomIds, id]
        : draft.roomIds.filter((r) => r !== id),
    });
  const others = s.rooms.filter((r) => !draft.roomIds.includes(r.id));
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="point-name">Nome do ponto</Label>
        <Input
          id="point-name"
          placeholder="Ex.: Kids 0-3, Entrada lateral"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="font-medium text-sm">
          Salas que este ponto atende
        </legend>
        <p className="text-muted-foreground text-xs">
          Uma criança que não cabe em nenhuma sala aberta espera aqui: a equipe
          do ponto aceita e escolhe a sala, ou não aceita.
        </p>
        <ol className="space-y-1">
          {draft.roomIds.map((id) => (
            <li
              key={id}
              className="flex items-center gap-2 rounded-lg border bg-card px-2 py-1"
            >
              <Checkbox
                checked
                onCheckedChange={() => toggle({ id, on: false })}
                aria-label={`Tirar ${roomName({ s, id })}`}
              />
              <span className="flex-1 text-sm">{roomName({ s, id })}</span>
            </li>
          ))}
          {others.map((r) => (
            <li key={r.id} className="flex items-center gap-2 px-2 py-1">
              <Checkbox
                checked={false}
                onCheckedChange={() => toggle({ id: r.id, on: true })}
                aria-label={`Atender ${r.name}`}
              />
              <span className="flex-1 text-muted-foreground text-sm">
                {r.name}
              </span>
            </li>
          ))}
        </ol>
        {s.rooms.length === 0 ? (
          <p className="text-sm">
            Ainda não há salas. Marque setores como sala na Estrutura do
            ministério.
          </p>
        ) : null}
      </fieldset>
      <div className="space-y-1.5">
        <Label>Saída das etiquetas</Label>
        <Select
          value={draft.output}
          onValueChange={(output) =>
            setDraft({ ...draft, output: output as ProtoPoint['output'] })
          }
        >
          <SelectTrigger className="w-full">
            <SelectValue>
              {(value: string) =>
                value === 'virtual'
                  ? 'Impressora virtual'
                  : 'Impressora de etiquetas'
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="virtual">Impressora virtual</SelectItem>
            <SelectItem value="printer" disabled>
              Impressora de etiquetas (módulo de impressão, em breve)
            </SelectItem>
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          Impressora virtual: abra a página dela em qualquer aparelho no ponto.
          As etiquetas aparecem lá e você imprime na impressora que esse
          aparelho tiver. Sem a página aberta, o check-in funciona sem etiqueta.
        </p>
      </div>
    </div>
  );
}

function ArchiveBlock({ name, onArchive }: ArchiveBlockProps) {
  const { serviceRunning } = useProto();
  return serviceRunning ? (
    <Alert>
      <AlertDescription>
        Não dá para arquivar {name} agora: há crianças com check-in aberto feito
        aqui. A retirada delas acontece neste ponto.
      </AlertDescription>
    </Alert>
  ) : (
    <Button type="button" variant="destructive" onClick={onArchive}>
      Arquivar ponto
    </Button>
  );
}

function PointDialog({ point, onClose }: PointDialogProps) {
  const { s, draft, setDraft, isNew, save, archive } = usePointDraft(point);
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={isNew ? 'Novo ponto de check-in' : `Editar ${point.name}`}
      wide
      footer={
        <div className="flex w-full justify-between gap-2">
          {isNew ? (
            <span />
          ) : (
            <ArchiveBlock
              name={point.name}
              onArchive={() => {
                archive();
                onClose();
              }}
            />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                save();
                onClose();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_17rem]">
        <PointFields s={s} draft={draft} setDraft={setDraft} />
        <QrPanel
          seed={point.id}
          address={`igreja.app/k/${point.id}`}
          pending={isNew}
          note="Este QR é do ponto para sempre: mudar nome, salas ou logo não muda o endereço. Use como quiser: no telão, num banner, num cartaz."
        />
      </div>
    </ResponsiveFormSurface>
  );
}

function PosterSheet({ name, small = false }: PosterSheetProps) {
  return (
    <div
      className={
        small
          ? 'mx-auto aspect-[210/297] w-full max-w-64 space-y-3 rounded-md bg-white p-5 text-center text-neutral-900 ring-1 ring-black/10'
          : 'poster-sheet mx-auto aspect-[210/297] w-full max-w-[560px] space-y-8 bg-white p-12 text-center text-neutral-900 ring-1 ring-black/10 print:max-w-none print:ring-0'
      }
    >
      <p
        className={small ? 'font-semibold text-base' : 'font-semibold text-4xl'}
      >
        Check-in do Kids
      </p>
      <p className={small ? 'text-sm' : 'text-2xl'}>{name}</p>
      <Qr seed={name} className={small ? 'mx-auto w-28' : 'mx-auto w-72'} />
      <ol
        className={
          small
            ? 'space-y-1 text-left text-[0.6rem]'
            : 'mx-auto max-w-sm space-y-3 text-left text-xl'
        }
      >
        <li>1. Abra a câmera do celular e aponte para o código.</li>
        <li>2. Entre com sua conta (ou crie uma, leva um minuto).</li>
        <li>
          3. Escolha as crianças. Pronto: o código de retirada fica no seu
          celular.
        </li>
      </ol>
    </div>
  );
}

export function PosterScreen({ id }: PosterScreenProps) {
  const s = useProto();
  const point = s.points.find((p) => p.id === id);
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <KidsLink tela="pontos">Voltar aos pontos</KidsLink>
        <Button type="button" onClick={() => window.print()}>
          <Printer /> Imprimir cartaz (A4)
        </Button>
      </div>
      {point ? (
        <PosterSheet name={point.name} />
      ) : (
        <p className="text-muted-foreground">Este ponto não está mais ativo.</p>
      )}
    </section>
  );
}
