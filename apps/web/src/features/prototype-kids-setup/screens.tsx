// PROTOTYPE (wayfinder #1095): checklist, Kids settings, Crianças, Child page, Visitantes. Never merge.
import { Link } from '@tanstack/react-router';
import { CircleCheck, CircleDashed, Search, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { KidsLink, NumberField, useKidsNav } from './kit';
import {
  BIG_SCREEN_SECTORS,
  type ChecklistItem,
  checklist,
  type ProtoChild,
  type ProtoVisitor,
  roomName,
  update,
  useProto,
} from './store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

interface GapFixProps {
  gap: ChecklistItem['gaps'][number];
}

interface ChecklistProps {
  compact?: boolean;
}

interface PlacementProps {
  child: ProtoChild;
}

interface ChildPageProps {
  id?: string;
}

interface FilterSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}

export function useChecklist() {
  const items = checklist(useProto());
  return { items, open: items.filter((i) => !i.done).length };
}

export function GapFix({ gap }: GapFixProps) {
  return gap.tela ? (
    <KidsLink tela={gap.tela} className="text-sm">
      {gap.fix}
    </KidsLink>
  ) : (
    <Link
      to={gap.href ?? '/app'}
      className="font-medium text-sm underline underline-offset-4"
    >
      {gap.fix}
    </Link>
  );
}

/** Full checklist: each line done or its gaps with the link that fixes them. */
export function Checklist({ compact = false }: ChecklistProps) {
  const { items } = useChecklist();
  const shown = compact ? items.filter((i) => !i.done) : items;
  return (
    <ul
      className={cn(
        'divide-y',
        compact && 'surface-subtle radius-surface px-3',
      )}
    >
      {shown.map((item) => (
        <li key={item.id} className="flex gap-3 py-2.5">
          {item.done ? (
            <CircleCheck
              className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400"
              aria-label="Feito"
            />
          ) : (
            <CircleDashed
              className="mt-0.5 size-4 shrink-0 text-amber-700 dark:text-amber-400"
              aria-label="Falta"
            />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <p
              className={cn(
                'text-sm',
                item.done ? 'text-muted-foreground' : 'font-medium',
              )}
            >
              {item.title}
            </p>
            {item.gaps.map((gap) => (
              <p
                key={gap.text}
                className="flex flex-wrap items-baseline gap-x-3 text-muted-foreground text-sm"
              >
                {gap.text} <GapFix gap={gap} />
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function KidsSettings() {
  const s = useProto();
  const [draft, setDraft] = useState(s.settings);
  const bigScreen = BIG_SCREEN_SECTORS.find(
    (b) => b.id === s.bigScreenSectorId,
  );
  return (
    <section className="surface-panel space-y-5 p-4">
      <div className="workspace-section-header">
        <h2 className="font-semibold text-lg">Configurações do Kids</h2>
        <p className="workspace-section-description">
          Valem para todas as salas desta igreja. Uma mudança vale para o que
          começar depois: chamadas e check-ins em andamento continuam como
          estavam.
        </p>
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <NumberField
          id="call-after"
          label="Chamada sem resposta depois de"
          hint="Aí a equipe pode chamar de novo ou mostrar o número no telão."
          unit="minutos"
          value={draft.callAfter}
          onChange={(v) => setDraft({ ...draft, callAfter: v ?? 0 })}
        />
        <NumberField
          id="drop-window"
          label="Tempo para levar até a sala"
          hint="Do check-in num ponto até a chegada na sala, no começo do culto."
          unit="minutos"
          value={draft.dropWindow}
          onChange={(v) => setDraft({ ...draft, dropWindow: v ?? 0 })}
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="font-medium text-sm">Etiqueta do responsável</legend>
        <RadioGroup
          value={draft.guardianTag}
          onValueChange={(guardianTag) =>
            setDraft({
              ...draft,
              guardianTag: guardianTag as typeof draft.guardianTag,
            })
          }
        >
          {(
            [
              [
                'sem-app',
                'Só para quem não tem o app',
                'Quem tem o app mostra o código no celular.',
              ],
              [
                'sempre',
                'Sempre',
                'Todo check-in imprime a etiqueta do responsável.',
              ],
              [
                'nunca',
                'Nunca',
                'Só o código no celular. Quem não tem o app fica sem.',
              ],
            ] as const
          ).map(([value, label, hint]) => (
            <Label
              key={value}
              className="flex items-start gap-3 rounded-lg border p-3 font-normal"
            >
              <RadioGroupItem value={value} className="mt-0.5" />
              <span>
                <span className="block font-medium">{label}</span>
                <span className="block text-muted-foreground">{hint}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
        <p className="text-muted-foreground text-xs">
          Check-in feito no balcão sempre imprime a etiqueta do responsável.
        </p>
      </fieldset>
      <p className="text-muted-foreground text-sm">
        Telão:{' '}
        {bigScreen
          ? `quem está escalado em ${bigScreen.name} (${bigScreen.ministry})`
          : 'nenhum setor escolhido, avise a projeção por outro meio'}
        . Quem muda é a administração, em{' '}
        <Link
          to="/app/church-settings"
          className="font-medium text-foreground underline underline-offset-4"
        >
          Configurações da igreja
        </Link>
        .
      </p>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => setDraft(s.settings)}
        >
          Descartar
        </Button>
        <Button
          type="button"
          onClick={() => update(() => ({ settings: draft }))}
        >
          Salvar
        </Button>
      </div>
    </section>
  );
}

function Placement({ child }: PlacementProps) {
  const s = useProto();
  return child.placementRoomId ? (
    <span>
      {roomName({ s, id: child.placementRoomId })}{' '}
      <Badge variant="secondary">sala fixa</Badge>
    </span>
  ) : (
    <span>
      {roomName({ s, id: child.ageRoomId }) || 'Nenhuma sala cabe'}{' '}
      <span className="text-muted-foreground">pela idade</span>
    </span>
  );
}

export function ChildrenTable() {
  const s = useProto();
  const [q, setQ] = useState('');
  const [age, setAge] = useState('todas');
  const [room, setRoom] = useState('todas');
  const [flag, setFlag] = useState('todas');
  // shortcut: filters in memory; the real list sends these as query params and filters server-side.
  const items = s.children.filter((c) => {
    const text = `${c.name} ${c.family} ${c.birth} ${c.guardians.map((g) => g.name).join(' ')}`;
    const [min, max] = age === 'todas' ? [0, 99] : age.split('-').map(Number);
    const today = c.placementRoomId ?? c.ageRoomId;
    return (
      text.toLowerCase().includes(q.toLowerCase()) &&
      c.years >= min &&
      c.years <= max &&
      (room === 'todas' || today === room) &&
      (flag === 'todas' ||
        (flag === 'restricao' && c.restriction) ||
        (flag === 'visitante' && c.visitor) ||
        (flag === 'fixa' && c.placementRoomId))
    );
  });
  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="workspace-section-header">
        <h2 className="font-semibold text-lg">Crianças</h2>
        <p className="workspace-section-description">
          Crianças das famílias ligadas a esta igreja. Busque pelo nome da
          criança, do responsável, pelo sobrenome da família ou pela data de
          nascimento, e filtre por idade, sala ou situação.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full max-w-sm">
          <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Buscar criança, responsável, família ou nascimento"
            placeholder="Nome, responsável, família ou nascimento"
            className="pl-8"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <FilterSelect
          label="Idade"
          value={age}
          onChange={setAge}
          options={[
            ['todas', 'Todas as idades'],
            ['0-1', '0 a 1 ano'],
            ['2-3', '2 a 3 anos'],
            ['4-6', '4 a 6 anos'],
            ['7-10', '7 a 10 anos'],
          ]}
        />
        <FilterSelect
          label="Sala"
          value={room}
          onChange={setRoom}
          options={[
            ['todas', 'Todas as salas'],
            ...s.rooms.map((r) => [r.id, r.name] as [string, string]),
          ]}
        />
        <FilterSelect
          label="Situação"
          value={flag}
          onChange={setFlag}
          options={[
            ['todas', 'Todas'],
            ['restricao', 'Com restrição de retirada'],
            ['fixa', 'Com sala fixa'],
            ['visitante', 'Visitantes'],
          ]}
        />
      </div>
      <DataTable<ProtoChild>
        aria-label="Crianças"
        columns={[
          { id: 'name', name: 'Criança', isRowHeader: true },
          { id: 'guardians', name: 'Responsáveis' },
          { id: 'room', name: 'Sala' },
          { id: 'flags', name: 'Atenção' },
          { id: 'actions', name: 'Ações' },
        ]}
        items={items}
        dependencies={[s, q, age, room, flag]}
        rowId={({ item }) => item.id}
        renderCell={({ item, column }) => {
          if (column.id === 'name')
            return (
              <span>
                <span className="font-medium">{item.name}</span>{' '}
                <span className="text-muted-foreground">
                  {item.age} · {item.birth}
                </span>
              </span>
            );
          if (column.id === 'guardians')
            return (
              <span className="truncate">
                <span className="text-muted-foreground">
                  Família {item.family}:{' '}
                </span>
                {item.guardians.map((g) => g.name).join(', ')}
              </span>
            );
          if (column.id === 'room') return <Placement child={item} />;
          if (column.id === 'flags' && item.visitor)
            return <Badge variant="outline">Visitante</Badge>;
          if (column.id === 'flags')
            return item.restriction ? (
              <Badge variant="destructive">
                <ShieldAlert /> Restrição de retirada
              </Badge>
            ) : null;
          return null;
        }}
        rowActions={({ item }) => (
          <div className="flex w-full justify-end">
            <KidsLink tela="crianca" id={item.id} className="text-xs">
              Abrir
            </KidsLink>
          </div>
        )}
        renderMobileCard={({ item }) => (
          <div className="surface-subtle workspace-panel space-y-1">
            <KidsLink tela="crianca" id={item.id}>
              {item.name}
            </KidsLink>
            <p className="text-muted-foreground text-sm">
              <Placement child={item} />
            </p>
          </div>
        )}
        emptyContent={
          <p className="text-muted-foreground text-sm" role="status">
            {q
              ? 'Ninguém com esse nome.'
              : 'Nenhuma família ligada a esta igreja ainda.'}
          </p>
        }
      />
    </section>
  );
}

export function ChildPage({ id }: ChildPageProps) {
  const s = useProto();
  const child = s.children.find((c) => c.id === id);
  const [reason, setReason] = useState(child?.restriction?.reason ?? '');
  const [who, setWho] = useState(child?.restriction?.guardian ?? '');
  if (!child) return <p>Criança não encontrada.</p>;
  const patch = (change: Partial<ProtoChild>) =>
    update((st) => ({
      children: st.children.map((c) =>
        c.id === child.id ? { ...c, ...change } : c,
      ),
    }));

  return (
    <div className="space-y-4">
      <KidsLink tela="criancas">Voltar às crianças</KidsLink>
      <section className="surface-panel space-y-3 p-4">
        <h2 className="font-semibold text-2xl">
          {child.name}{' '}
          <span className="font-normal text-base text-muted-foreground">
            {child.age}
          </span>
        </h2>
        <p className="text-sm">
          <span className="text-muted-foreground">Responsáveis: </span>
          {child.guardians.map((g) => g.name).join(', ')}
          {child.care.length ? (
            <span className="text-muted-foreground">
              {' '}
              · Cuidados: {child.care.join(', ')}
            </span>
          ) : null}
        </p>
        <p className="text-muted-foreground text-xs">
          Os dados da família são dos responsáveis e só eles mudam, pelo app.
        </p>
      </section>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="surface-panel space-y-3 p-4">
          <h3 className="font-semibold">Sala</h3>
          <Select
            value={child.placementRoomId ?? 'idade'}
            onValueChange={(v) =>
              patch({ placementRoomId: v === 'idade' ? null : (v as string) })
            }
          >
            <SelectTrigger className="w-full max-w-sm">
              <SelectValue>
                {(v: string) =>
                  v === 'idade'
                    ? `Pela idade (hoje: ${roomName({ s, id: child.ageRoomId })})`
                    : `Sala fixa: ${roomName({ s, id: v })}`
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="idade">
                Pela idade (hoje: {roomName({ s, id: child.ageRoomId })})
              </SelectItem>
              {s.rooms.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  Sala fixa: {r.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground text-xs">
            Sala fixa vale em todo culto, até alguém tirar. A equipe ainda pode
            trocar a criança de sala no dia.
          </p>
        </section>
        <section className="surface-panel space-y-3 p-4">
          <h3 className="font-semibold">Restrição de retirada</h3>
          <p className="text-muted-foreground text-xs">
            Só depois de ver o documento (decisão judicial, por exemplo). O
            responsável escolhido não retira a criança nem recebe chamadas. O
            motivo só os líderes do Kids veem.
          </p>
          <Select
            value={who || 'ninguem'}
            onValueChange={(v) => setWho(v === 'ninguem' ? '' : (v as string))}
          >
            <SelectTrigger className="w-full max-w-sm">
              <SelectValue>
                {(v: string) => (v === 'ninguem' ? 'Sem restrição' : v)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ninguem">Sem restrição</SelectItem>
              {child.guardians.map((g) => (
                <SelectItem key={g.name} value={g.name}>
                  {g.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {who ? (
            <div className="space-y-1.5">
              <Label htmlFor="restr-reason">Motivo</Label>
              <Textarea
                id="restr-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button
              type="button"
              disabled={who !== '' && reason.trim() === ''}
              onClick={() =>
                patch({ restriction: who ? { guardian: who, reason } : null })
              }
            >
              Salvar restrição
            </Button>
          </div>
        </section>
      </div>
      <section className="surface-panel space-y-3 p-4">
        <h3 className="font-semibold">Presença nesta igreja</h3>
        <DataTable
          aria-label="Presença"
          columns={[
            { id: 'date', name: 'Culto', isRowHeader: true },
            { id: 'room', name: 'Sala' },
            { id: 'inBy', name: 'Check-in por' },
            { id: 'outAt', name: 'Saída' },
          ]}
          items={child.attendance}
          rowId={({ item }) => item.date}
          renderCell={({ item, column }) =>
            item[column.id as keyof typeof item]
          }
          renderMobileCard={({ item }) => (
            <p className="text-sm">
              {item.date} · {item.room}
            </p>
          )}
          emptyContent={
            <p className="text-muted-foreground text-sm">Ainda não veio.</p>
          }
        />
      </section>
    </div>
  );
}

export function VisitorsTable() {
  const s = useProto();
  const remove = (v: ProtoVisitor) =>
    update((st) => ({ visitors: st.visitors.filter((x) => x.id !== v.id) }));
  return (
    <section className="surface-panel space-y-4 p-4">
      <div className="workspace-section-header">
        <h2 className="font-semibold text-lg">Visitantes</h2>
        <p className="workspace-section-description">
          Famílias cadastradas no balcão, sem conta. Somem sozinhas 30 dias
          depois do último check-in, a menos que o responsável crie a conta pelo
          QR da etiqueta.
        </p>
      </div>
      <DataTable<ProtoVisitor>
        aria-label="Visitantes"
        columns={[
          { id: 'guardian', name: 'Responsável', isRowHeader: true },
          { id: 'children', name: 'Crianças' },
          { id: 'last', name: 'Último check-in' },
          { id: 'left', name: 'Apagado' },
          { id: 'actions', name: 'Ações' },
        ]}
        items={s.visitors}
        dependencies={[s]}
        rowId={({ item }) => item.id}
        renderCell={({ item, column }) => {
          if (column.id === 'guardian')
            return (
              <span>
                <span className="font-medium">{item.guardian}</span>{' '}
                <span className="text-muted-foreground tabular-nums">
                  {item.phone}
                </span>
              </span>
            );
          if (column.id === 'children') return item.children.join(', ');
          if (column.id === 'last') return item.lastCheckin;
          if (column.id === 'left')
            return (
              <Badge
                variant={item.daysLeft <= 10 ? 'destructive' : 'secondary'}
              >
                em {item.daysLeft} dias
              </Badge>
            );
          return null;
        }}
        rowActions={({ item }) => (
          <div className="flex w-full justify-end">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => remove(item)}
            >
              Apagar agora
            </Button>
          </div>
        )}
        renderMobileCard={({ item }) => (
          <div className="surface-subtle workspace-panel flex items-center justify-between gap-2">
            <span className="text-sm">
              {item.guardian} · {item.children.join(', ')}
            </span>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => remove(item)}
            >
              Apagar
            </Button>
          </div>
        )}
        emptyContent={
          <p className="text-muted-foreground text-sm" role="status">
            Nenhum visitante cadastrado no balcão.
          </p>
        }
      />
    </section>
  );
}

export function useKidsTabs() {
  const { tela } = useKidsNav();
  const section =
    tela === 'ponto' || tela === 'cartaz'
      ? 'pontos'
      : tela === 'crianca'
        ? 'criancas'
        : tela;
  return section;
}

function FilterSelect({ label, value, onChange, options }: FilterSelectProps) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as string)}>
      <SelectTrigger aria-label={label} className="w-auto min-w-40">
        <SelectValue>
          {(v: string) => options.find(([id]) => id === v)?.[1] ?? label}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map(([id, name]) => (
          <SelectItem key={id} value={id}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
