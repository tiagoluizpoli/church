// PROTOTYPE (#1411 Notifications screens): throwaway, lives only on prototype/1411-notifications-screens.
// Three variants of the Notifications page, each with its own bell and Home "O que mudou", switchable via ?variant=A|B|C.
// ?state=cheio|lido resets the fixtures (lido = everything read, to see the empty bell and Home).
// Data is fixtures in memory: the new kinds, the structured body and the server-side filters don't exist yet.
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  CalendarCheck2,
  CalendarClock,
  CalendarX2,
  Check,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  Users,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { MobileDrawer } from '@/components/mobile-drawer';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { HomeWidget } from '@/features/home/components/home-widget';
import {
  CATEGORY_LABEL,
  freshFixtures,
  MINISTRIES,
} from '@/features/notifications/components/notifications.prototype.fixtures';
import type {
  KindLookResult,
  ProtoCategory,
  ProtoFilters,
  ProtoFiltersProps,
  ProtoItemProps,
  ProtoListProps,
  ProtoNotification,
  ProtoRow,
  ProtoSurfaceProps,
} from '@/features/notifications/components/notifications.prototype.types';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

export const VARIANTS = [
  { key: 'A', name: 'Tabela por dia' },
  { key: 'B', name: 'Precisa de você primeiro' },
  { key: 'C', name: 'Filtros ao lado' },
];
const STATES = [
  { key: 'cheio', name: 'Com não lidas' },
  { key: 'lido', name: 'Tudo lido' },
];

// ---------- in-memory store, shared by page, bell and Home ----------

let store: ProtoNotification[] = freshFixtures();
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function useStore() {
  return useSyncExternalStore(subscribe, () => store);
}
function markRead(id: string) {
  store = store.map((n) => (n.id === id ? { ...n, read: true } : n));
  emit();
}
function markAllRead() {
  store = store.map((n) => ({ ...n, read: true }));
  emit();
}
function resetStore(allRead: boolean) {
  store = freshFixtures().map((n) => (allRead ? { ...n, read: true } : n));
  emit();
}

function useProto() {
  return usePrototypeParams({ variants: VARIANTS, states: STATES });
}

/** Opening marks read and goes straight to the target; the variant rides along. */
function useOpen() {
  const navigate = useNavigate();
  const { variant } = useProto();
  return (item: ProtoNotification) => {
    markRead(item.id);
    const join = item.target.includes('?') ? '&' : '?';
    void navigate({ href: `${item.target}${join}variant=${variant}` });
  };
}

// ---------- shared bits ----------

function kindLook(category: ProtoCategory): KindLookResult {
  switch (category) {
    case 'escalas':
      return { Icon: CalendarCheck2, tone: 'agenda' };
    case 'disponibilidade':
      return { Icon: CalendarClock, tone: 'answer' };
    case 'trocas':
      return { Icon: ArrowLeftRight, tone: 'time' };
    case 'ministerios':
      return { Icon: Users, tone: 'serve' };
    default:
      return { Icon: CalendarX2, tone: 'notice' };
  }
}

function KindChip({ item, small }: ProtoItemProps & { small?: boolean }) {
  const { Icon, tone } = kindLook(item.category);
  return (
    <span
      aria-hidden
      className={cn('dash-chip relative shrink-0', small ? 'size-7' : 'size-8')}
      data-tone={tone}
    >
      <Icon className={small ? 'size-3.5' : 'size-4'} />
      {!item.read ? (
        <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-card" />
      ) : null}
    </span>
  );
}

function ActionTag({ item }: ProtoItemProps) {
  if (!item.action) return null;
  return (
    <span className="radius-control inline-flex h-6 shrink-0 items-center border border-primary/40 bg-primary/10 px-2 font-medium text-primary text-xs">
      {item.action}
    </span>
  );
}

const hasMore = (item: ProtoNotification) =>
  item.details.length > 0 || item.message != null;

const LABEL_TONE: Record<string, string> = {
  Adicionado: 'text-emerald-700 dark:text-emerald-400',
  Removido: 'text-destructive',
  Alterado: 'text-amber-700 dark:text-amber-400',
};

/** The full text, one line per Shift or change; never capped. */
function DetailBody({ item }: ProtoItemProps) {
  return (
    <div className="grid gap-1.5 text-sm">
      {item.details.map((line) => (
        <div key={line.text} className="flex gap-3">
          <span
            className={cn(
              'w-24 shrink-0 font-medium text-xs uppercase leading-5 tracking-wide',
              line.label ? LABEL_TONE[line.label] : 'text-muted-foreground',
            )}
          >
            {line.label ?? '·'}
          </span>
          <span className="tabular-nums">{line.text}</span>
        </div>
      ))}
      {item.message ? (
        <p className="text-pretty text-muted-foreground">{item.message}</p>
      ) : null}
    </div>
  );
}

function OpenTitle({ item }: ProtoItemProps) {
  const open = useOpen();
  return (
    <button
      type="button"
      onClick={() => open(item)}
      className={cn(
        'max-w-full shrink-0 truncate text-left hover:underline focus-visible:underline',
        !item.read && 'font-semibold',
      )}
    >
      {item.title}
    </button>
  );
}

function RowButtons({
  item,
  expanded,
  onToggle,
}: ProtoItemProps & { expanded: boolean; onToggle: (id: string) => void }) {
  return (
    <span className="flex items-center justify-end gap-1">
      {hasMore(item) ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-expanded={expanded}
          aria-label={expanded ? 'Recolher' : 'Ver tudo'}
          onClick={() => {
            if (!expanded) markRead(item.id);
            onToggle(item.id);
          }}
        >
          <ChevronDown
            className={cn('transition-transform', expanded && 'rotate-180')}
          />
        </Button>
      ) : (
        <span className="size-7" />
      )}
      {!item.read ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Marcar como lida"
                onClick={() => markRead(item.id)}
              >
                <Check />
              </Button>
            }
          />
          <TooltipContent>Marcar como lida</TooltipContent>
        </Tooltip>
      ) : (
        <span className="size-7" />
      )}
    </span>
  );
}

function applyFilters(items: ProtoNotification[], filters: ProtoFilters) {
  return items.filter(
    (n) =>
      (!filters.unreadOnly || !n.read) &&
      (!filters.category || n.category === filters.category) &&
      (!filters.ministry || n.ministry === filters.ministry) &&
      (!filters.from || n.date >= filters.from) &&
      (!filters.to || n.date <= filters.to),
  );
}

function buildRows(items: ProtoNotification[], expanded: Set<string>) {
  const rows: ProtoRow[] = [];
  let day = '';
  for (const item of items) {
    if (item.day !== day) {
      day = item.day;
      rows.push({
        type: 'day',
        id: `day-${day}`,
        label: day,
        count: items.filter((n) => n.day === day).length,
      });
    }
    rows.push({ type: 'item', id: item.id, item });
    if (expanded.has(item.id))
      rows.push({ type: 'detail', id: `${item.id}-detail`, item });
  }
  return rows;
}

function useExpanded() {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return { expanded, toggle };
}

const ANY = '__any';
const FIELD = 'flex flex-col gap-1';
const TRIGGER = 'min-h-11 w-full md:min-h-0 md:w-48';

function CategorySelect({ filters, onChange }: ProtoFiltersProps) {
  return (
    <div className={FIELD}>
      <Label htmlFor="proto-filter-type">Tipo</Label>
      <Select
        value={filters.category ?? ANY}
        onValueChange={(value) =>
          onChange({
            ...filters,
            category: value === ANY ? undefined : (value as ProtoCategory),
          })
        }
      >
        <SelectTrigger id="proto-filter-type" className={TRIGGER}>
          <SelectValue>
            {filters.category ? CATEGORY_LABEL[filters.category] : 'Todos'}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Todos</SelectItem>
          {Object.entries(CATEGORY_LABEL).map(([key, label]) => (
            <SelectItem key={key} value={key}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function MinistrySelect({ filters, onChange }: ProtoFiltersProps) {
  return (
    <div className={FIELD}>
      <Label htmlFor="proto-filter-ministry">Ministério</Label>
      <Select
        value={filters.ministry ?? ANY}
        onValueChange={(value) =>
          onChange({
            ...filters,
            ministry: value === ANY ? undefined : (value ?? undefined),
          })
        }
      >
        <SelectTrigger id="proto-filter-ministry" className={TRIGGER}>
          <SelectValue>{filters.ministry ?? 'Todos'}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>Todos</SelectItem>
          {MINISTRIES.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function PeriodFields({ filters, onChange }: ProtoFiltersProps) {
  return (
    <div className={FIELD}>
      <span className="font-medium text-sm leading-none">Período</span>
      <div className="flex items-center gap-2">
        <Input
          aria-label="De"
          type="date"
          value={filters.from ?? ''}
          onChange={(e) =>
            onChange({ ...filters, from: e.target.value || undefined })
          }
          className="min-h-11 md:min-h-0 md:w-36"
        />
        <span className="text-muted-foreground text-sm">até</span>
        <Input
          aria-label="Até"
          type="date"
          value={filters.to ?? ''}
          onChange={(e) =>
            onChange({ ...filters, to: e.target.value || undefined })
          }
          className="min-h-11 md:min-h-0 md:w-36"
        />
      </div>
    </div>
  );
}

function UnreadToggle({ filters, onChange }: ProtoFiltersProps) {
  return (
    <div className="flex min-h-11 items-center gap-2 md:min-h-8">
      <Switch
        id="proto-filter-unread"
        checked={filters.unreadOnly}
        onCheckedChange={(checked) =>
          onChange({ ...filters, unreadOnly: checked })
        }
      />
      <Label htmlFor="proto-filter-unread">Não lidas</Label>
    </div>
  );
}

function MarkAllButton() {
  const items = useStore();
  const unread = items.filter((n) => !n.read).length;
  return (
    <Button
      type="button"
      variant="outline"
      disabled={unread === 0}
      onClick={markAllRead}
      className="min-h-11 md:min-h-0"
    >
      <CheckCheck />
      Marcar todas como lidas
    </Button>
  );
}

function EmptyFiltered({ onClear }: { onClear: () => void }) {
  return (
    <div className="space-y-2" role="status">
      <p className="text-muted-foreground">
        Nenhuma notificação com esses filtros.
      </p>
      <Button type="button" variant="outline" onClick={onClear}>
        Limpar filtros
      </Button>
    </div>
  );
}

const INTRO = {
  title: 'Notificações',
  description:
    'Avisos sobre suas escalas, disponibilidade, trocas e ministérios. Clique em um para ir direto ao assunto.',
};

// ---------- the table, shared by A and B (B drops the action column) ----------

function DayTable({
  items,
  expanded,
  onToggle,
  showAction = true,
}: ProtoListProps) {
  const rows = buildRows(items, expanded);
  const columns: DataTableColumn[] = [
    { id: 'kind', name: 'Tipo', hideName: true },
    { id: 'notification', name: 'Notificação', isRowHeader: true },
    ...(showAction ? [{ id: 'action', name: 'Ação', hideName: true }] : []),
    { id: 'when', name: 'Hora' },
    { id: 'actions', name: 'Ações' },
  ];
  return (
    <DataTable
      aria-label="Notificações"
      columns={columns}
      items={rows}
      mobileItems={rows.filter((row) => row.type !== 'detail')}
      rowId={({ item }) => item.id}
      rowKey={({ item }) =>
        item.type === 'day'
          ? item.id
          : `${item.id}-${item.item.read}-${expanded.has(item.item.id)}`
      }
      dependencies={[expanded, items]}
      rowSpansColumns={({ item }) => item.type !== 'item'}
      rowClassName={({ item }) =>
        item.type === 'day'
          ? 'bg-muted/40'
          : item.type === 'detail'
            ? 'bg-muted/20'
            : undefined
      }
      renderCell={({ item: row, column }) => {
        if (row.type === 'day')
          return (
            <span className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
              {row.label}
            </span>
          );
        if (row.type === 'detail')
          return (
            <div className="py-1 pl-11">
              <DetailBody item={row.item} />
            </div>
          );
        const { item } = row;
        if (column.id === 'kind') return <KindChip item={item} />;
        if (column.id === 'notification')
          return (
            <span className="flex min-w-0 max-w-[52rem] items-baseline gap-2">
              <OpenTitle item={item} />
              <span className="truncate text-muted-foreground text-sm">
                {item.summary}
              </span>
            </span>
          );
        if (column.id === 'action') return <ActionTag item={item} />;
        if (column.id === 'when')
          return (
            <span className="text-muted-foreground text-sm tabular-nums">
              {item.time}
            </span>
          );
        if (column.id === 'actions')
          return (
            <RowButtons
              item={item}
              expanded={expanded.has(item.id)}
              onToggle={onToggle}
            />
          );
        return null;
      }}
      renderMobileCard={({ item: row }) => {
        if (row.type === 'day')
          return (
            <p className="pt-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">
              {row.label}
            </p>
          );
        const { item } = row;
        return (
          <div className="surface-subtle workspace-panel grid gap-2">
            <div className="flex items-start gap-3">
              <KindChip item={item} />
              <div className="grid min-w-0 flex-1 gap-0.5">
                <OpenTitle item={item} />
                <span className="line-clamp-2 text-muted-foreground text-sm">
                  {item.summary}
                </span>
                <span className="flex items-center gap-2 text-muted-foreground text-xs">
                  {item.time}
                  <ActionTag item={item} />
                </span>
              </div>
              <RowButtons
                item={item}
                expanded={expanded.has(item.id)}
                onToggle={onToggle}
              />
            </div>
            {expanded.has(item.id) ? <DetailBody item={item} /> : null}
          </div>
        );
      }}
    />
  );
}

// ---------- Variant A: Tabela por dia ----------

function PageA() {
  const all = useStore();
  const [filters, setFilters] = useState<ProtoFilters>({ unreadOnly: false });
  const { expanded, toggle } = useExpanded();
  const items = applyFilters(all, filters);
  const props = { filters, onChange: setFilters, all };
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel {...INTRO} />
      <div className="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-end">
        <CategorySelect {...props} />
        <MinistrySelect {...props} />
        <PeriodFields {...props} />
        <UnreadToggle {...props} />
        <div className="md:ml-auto">
          <MarkAllButton />
        </div>
      </div>
      {items.length === 0 ? (
        <EmptyFiltered onClear={() => setFilters({ unreadOnly: false })} />
      ) : (
        <Card className="surface-panel">
          <CardContent>
            <DayTable items={items} expanded={expanded} onToggle={toggle} />
          </CardContent>
        </Card>
      )}
    </WorkspacePage>
  );
}

// ---------- Variant B: Precisa de você primeiro ----------

function NeedsYouCard() {
  const all = useStore();
  const open = useOpen();
  const pending = all.filter((n) => n.action && !n.read);
  if (pending.length === 0) return null;
  return (
    <Card className="surface-panel border-primary/30">
      <CardContent className="grid gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="font-semibold text-lg">Precisa de você</h2>
          <span className="text-muted-foreground text-sm">
            {pending.length} {pending.length === 1 ? 'pendência' : 'pendências'}
          </span>
        </div>
        <ul className="grid gap-2 md:grid-cols-2">
          {pending.map((item) => (
            <li
              key={item.id}
              className="surface-subtle flex items-center gap-3 p-3"
            >
              <KindChip item={item} />
              <div className="grid min-w-0 flex-1">
                <span className="truncate font-semibold text-sm">
                  {item.title}
                </span>
                <span className="truncate text-muted-foreground text-sm">
                  {item.summary}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                className="min-h-11 md:min-h-0"
                onClick={() => open(item)}
              >
                {item.action}
                <ArrowRight />
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ChipToggle({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'radius-control inline-flex min-h-11 items-center gap-1.5 border px-3 text-sm md:min-h-8',
        pressed
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border hover:bg-accent',
      )}
    >
      {children}
    </button>
  );
}

function PageB() {
  const all = useStore();
  const [filters, setFilters] = useState<ProtoFilters>({ unreadOnly: false });
  const { expanded, toggle } = useExpanded();
  const items = applyFilters(all, filters);
  const props = { filters, onChange: setFilters, all };
  const unread = all.filter((n) => !n.read).length;
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel {...INTRO} />
      <NeedsYouCard />
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChipToggle
            pressed={!filters.unreadOnly}
            onClick={() => setFilters({ ...filters, unreadOnly: false })}
          >
            Todas
          </ChipToggle>
          <ChipToggle
            pressed={filters.unreadOnly}
            onClick={() => setFilters({ ...filters, unreadOnly: true })}
          >
            Não lidas
            <Badge variant="secondary" className="tabular-nums">
              {unread}
            </Badge>
          </ChipToggle>
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          {Object.entries(CATEGORY_LABEL).map(([key, label]) => (
            <ChipToggle
              key={key}
              pressed={filters.category === key}
              onClick={() =>
                setFilters({
                  ...filters,
                  category:
                    filters.category === key
                      ? undefined
                      : (key as ProtoCategory),
                })
              }
            >
              {label}
            </ChipToggle>
          ))}
        </div>
        <div className="flex flex-col gap-3 md:flex-row md:items-end">
          <MinistrySelect {...props} />
          <PeriodFields {...props} />
          <div className="md:ml-auto">
            <MarkAllButton />
          </div>
        </div>
      </div>
      {items.length === 0 ? (
        <EmptyFiltered onClear={() => setFilters({ unreadOnly: false })} />
      ) : (
        <Card className="surface-panel">
          <CardContent>
            <DayTable
              items={items}
              expanded={expanded}
              onToggle={toggle}
              showAction={false}
            />
          </CardContent>
        </Card>
      )}
    </WorkspacePage>
  );
}

// ---------- Variant C: Filtros ao lado ----------

function RailButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'radius-control flex min-h-11 w-full items-center justify-between px-2.5 text-left text-sm md:min-h-8',
        active
          ? 'bg-accent font-medium text-accent-foreground'
          : 'hover:bg-accent/60',
      )}
    >
      {label}
      <span className="text-muted-foreground text-xs tabular-nums">
        {count}
      </span>
    </button>
  );
}

function FilterRail({ filters, onChange, all }: ProtoFiltersProps) {
  const base = applyFilters(all, { ...filters, category: undefined });
  return (
    <aside className="surface-panel workspace-panel grid content-start gap-5 lg:sticky lg:top-4">
      <div className="grid gap-1">
        <p className="px-2.5 font-medium text-muted-foreground text-xs uppercase tracking-wide">
          Mostrar
        </p>
        <RailButton
          active={!filters.unreadOnly}
          onClick={() => onChange({ ...filters, unreadOnly: false })}
          label="Todas"
          count={all.length}
        />
        <RailButton
          active={filters.unreadOnly}
          onClick={() => onChange({ ...filters, unreadOnly: true })}
          label="Não lidas"
          count={all.filter((n) => !n.read).length}
        />
      </div>
      <div className="grid gap-1">
        <p className="px-2.5 font-medium text-muted-foreground text-xs uppercase tracking-wide">
          Tipo
        </p>
        <RailButton
          active={!filters.category}
          onClick={() => onChange({ ...filters, category: undefined })}
          label="Todos"
          count={base.length}
        />
        {Object.entries(CATEGORY_LABEL).map(([key, label]) => (
          <RailButton
            key={key}
            active={filters.category === key}
            onClick={() =>
              onChange({ ...filters, category: key as ProtoCategory })
            }
            label={label}
            count={base.filter((n) => n.category === key).length}
          />
        ))}
      </div>
      <MinistrySelect filters={filters} onChange={onChange} all={all} />
      <div className="grid gap-2">
        <span className="font-medium text-sm leading-none">Período</span>
        <Input
          aria-label="De"
          type="date"
          value={filters.from ?? ''}
          onChange={(e) =>
            onChange({ ...filters, from: e.target.value || undefined })
          }
        />
        <Input
          aria-label="Até"
          type="date"
          value={filters.to ?? ''}
          onChange={(e) =>
            onChange({ ...filters, to: e.target.value || undefined })
          }
        />
      </div>
    </aside>
  );
}

function PageC() {
  const all = useStore();
  const [filters, setFilters] = useState<ProtoFilters>({ unreadOnly: false });
  const { expanded, toggle } = useExpanded();
  const items = applyFilters(all, filters);
  const unread = all.filter((n) => !n.read).length;
  const firstOfDay = new Set(
    items.filter((n, i) => items[i - 1]?.day !== n.day).map((n) => n.id),
  );
  const rows = items.flatMap((item) =>
    expanded.has(item.id)
      ? [
          { type: 'item' as const, id: item.id, item },
          { type: 'detail' as const, id: `${item.id}-detail`, item },
        ]
      : [{ type: 'item' as const, id: item.id, item }],
  );
  const columns: DataTableColumn[] = [
    { id: 'day', name: 'Dia' },
    { id: 'notification', name: 'Notificação', isRowHeader: true },
    { id: 'action', name: 'Ação', hideName: true },
    { id: 'when', name: 'Hora' },
    { id: 'actions', name: 'Ações' },
  ];
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel {...INTRO} />
      <div className="grid gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
        <FilterRail filters={filters} onChange={setFilters} all={all} />
        <Card className="surface-panel">
          <CardContent className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground text-sm">
                {items.length} notificações · {unread} não lidas
              </p>
              <MarkAllButton />
            </div>
            {items.length === 0 ? (
              <EmptyFiltered
                onClear={() => setFilters({ unreadOnly: false })}
              />
            ) : (
              <DataTable
                aria-label="Notificações"
                columns={columns}
                items={rows}
                mobileItems={rows.filter((row) => row.type === 'item')}
                rowId={({ item }) => item.id}
                rowKey={({ item }) =>
                  `${item.id}-${item.item.read}-${expanded.has(item.item.id)}`
                }
                dependencies={[expanded, items]}
                rowSpansColumns={({ item }) => item.type === 'detail'}
                rowClassName={({ item }) =>
                  item.type === 'detail'
                    ? 'bg-muted/20'
                    : firstOfDay.has(item.id) && items[0]?.id !== item.id
                      ? 'border-t-2 border-t-border'
                      : undefined
                }
                renderCell={({ item: row, column }) => {
                  const { item } = row;
                  if (row.type === 'detail')
                    return (
                      <div className="py-1 pl-40">
                        <DetailBody item={item} />
                      </div>
                    );
                  if (column.id === 'day')
                    return firstOfDay.has(item.id) ? (
                      <span className="whitespace-nowrap font-medium text-sm">
                        {item.day}
                      </span>
                    ) : null;
                  if (column.id === 'notification')
                    return (
                      <span className="flex min-w-0 max-w-[48rem] items-center gap-2.5">
                        <KindChip item={item} small />
                        <OpenTitle item={item} />
                        <span className="truncate text-muted-foreground text-sm">
                          {item.summary}
                        </span>
                      </span>
                    );
                  if (column.id === 'action') return <ActionTag item={item} />;
                  if (column.id === 'when')
                    return (
                      <span className="text-muted-foreground text-sm tabular-nums">
                        {item.time}
                      </span>
                    );
                  if (column.id === 'actions')
                    return (
                      <RowButtons
                        item={item}
                        expanded={expanded.has(item.id)}
                        onToggle={toggle}
                      />
                    );
                  return null;
                }}
                renderMobileCard={({ item: row }) => {
                  const { item } = row;
                  return (
                    <div className="surface-subtle workspace-panel grid gap-2">
                      <div className="flex items-start gap-3">
                        <KindChip item={item} small />
                        <div className="grid min-w-0 flex-1 gap-0.5">
                          <OpenTitle item={item} />
                          <span className="line-clamp-2 text-muted-foreground text-sm">
                            {item.summary}
                          </span>
                          <span className="flex items-center gap-2 text-muted-foreground text-xs">
                            {item.day} · {item.time}
                            <ActionTag item={item} />
                          </span>
                        </div>
                        <RowButtons
                          item={item}
                          expanded={expanded.has(item.id)}
                          onToggle={toggle}
                        />
                      </div>
                      {expanded.has(item.id) ? (
                        <DetailBody item={item} />
                      ) : null}
                    </div>
                  );
                }}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </WorkspacePage>
  );
}

export function NotificationsPagePrototype() {
  const { variant } = useProto();
  if (variant === 'B') return <PageB />;
  if (variant === 'C') return <PageC />;
  return <PageA />;
}

// ---------- the bell ----------

function useShown(open: boolean) {
  const all = useStore();
  const [shownIds, setShownIds] = useState<string[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: snapshot only when it opens.
  useEffect(() => {
    if (open) setShownIds(all.filter((n) => !n.read).map((n) => n.id));
  }, [open]);
  return shownIds;
}

function useShownItems(shownIds: string[]) {
  const all = useStore();
  return all.filter((n) => shownIds.includes(n.id));
}

function AllReadLine({
  text,
  linkText,
  onNavigate,
}: {
  text: string;
  linkText: string;
  onNavigate?: () => void;
}) {
  const { variant } = useProto();
  return (
    <p className="flex items-center justify-center gap-2 py-3 text-muted-foreground text-sm">
      <CircleCheck className="size-4" aria-hidden />
      {text} ·
      <Link
        to="/app/notifications"
        search={{ variant } as never}
        onClick={onNavigate}
        className="text-primary underline-offset-4 hover:underline"
      >
        {linkText}
      </Link>
    </p>
  );
}

function SeeAll({ onNavigate }: { onNavigate: () => void }) {
  const { variant } = useProto();
  return (
    <Link
      to="/app/notifications"
      search={{ variant } as never}
      onClick={onNavigate}
      className="flex min-h-11 items-center justify-center border-t text-primary text-sm hover:underline md:min-h-9"
    >
      Ver todas
    </Link>
  );
}

/** A: icon chip, title over a muted one-line summary, tag or time on the right. */
function BellRowA({
  item,
  onNavigate,
}: ProtoItemProps & { onNavigate: () => void }) {
  const open = useOpen();
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate();
        open(item);
      }}
      className={cn(
        'radius-control flex w-full items-center gap-3 px-2 py-2 text-left hover:bg-accent',
        item.read && 'opacity-55',
      )}
    >
      <KindChip item={item} />
      <span className="grid min-w-0 flex-1">
        <span className={cn('truncate text-sm', !item.read && 'font-semibold')}>
          {item.title}
        </span>
        <span className="truncate text-muted-foreground text-xs">
          {item.summary}
        </span>
      </span>
      {item.action ? (
        <ActionTag item={item} />
      ) : (
        <span className="text-muted-foreground text-xs tabular-nums">
          {item.day === 'Hoje' ? item.time : item.day.split(',')[0]}
        </span>
      )}
    </button>
  );
}

/** C: one dense line per row, no icon chip. */
function BellRowC({
  item,
  onNavigate,
}: ProtoItemProps & { onNavigate: () => void }) {
  const open = useOpen();
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate();
        open(item);
      }}
      className={cn(
        'flex min-h-11 w-full items-center gap-2 border-b px-1 text-left text-sm last:border-b-0 hover:bg-accent md:min-h-9',
        item.read && 'opacity-55',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full',
          item.read ? 'bg-transparent' : 'bg-primary',
        )}
      />
      <span
        className={cn('min-w-0 flex-1 truncate', !item.read && 'font-medium')}
      >
        {item.title}
      </span>
      <ActionTag item={item} />
      <span className="w-12 shrink-0 text-right text-muted-foreground text-xs tabular-nums">
        {item.day === 'Hoje' ? item.time : item.day.split(',')[0]}
      </span>
    </button>
  );
}

function BellList({ shownIds, onNavigate }: ProtoSurfaceProps) {
  const { variant } = useProto();
  const items = useShownItems(shownIds);
  if (items.length === 0)
    return (
      <AllReadLine
        text="Tudo lido"
        linkText="Ver todas"
        onNavigate={onNavigate}
      />
    );
  if (variant === 'B') {
    const needs = items.filter((n) => n.action);
    const news = items.filter((n) => !n.action);
    return (
      <div className="grid">
        {needs.length ? (
          <>
            <p className="px-2 pt-1 pb-1 font-medium text-muted-foreground text-xs uppercase tracking-wide">
              Precisa de você
            </p>
            {needs.map((item) => (
              <BellRowA key={item.id} item={item} onNavigate={onNavigate} />
            ))}
          </>
        ) : null}
        {news.length ? (
          <>
            <p className="px-2 pt-3 pb-1 font-medium text-muted-foreground text-xs uppercase tracking-wide">
              Novidades
            </p>
            {news.map((item) => (
              <BellRowA key={item.id} item={item} onNavigate={onNavigate} />
            ))}
          </>
        ) : null}
        <SeeAll onNavigate={onNavigate} />
      </div>
    );
  }
  const Row = variant === 'C' ? BellRowC : BellRowA;
  return (
    <div className="grid">
      {items.map((item) => (
        <Row key={item.id} item={item} onNavigate={onNavigate} />
      ))}
      <SeeAll onNavigate={onNavigate} />
    </div>
  );
}

function BellBadge() {
  const unread = useStore().filter((n) => !n.read).length;
  if (unread === 0) return null;
  return (
    <Badge className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center px-1 text-[10px]">
      {unread}
    </Badge>
  );
}

export function NotificationBellPrototype() {
  const [open, setOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const { state } = useProto();
  const shownIds = useShown(open);
  useEffect(() => resetStore(state === 'lido'), [state]);
  const close = () => setOpen(false);
  const switcher = <PrototypeSwitcher variants={VARIANTS} states={STATES} />;
  if (!isDesktop)
    return (
      <>
        <button
          type="button"
          aria-label="Notificações"
          onClick={() => setOpen(true)}
          className="radius-icon relative flex h-11 w-11 items-center justify-center border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Bell className="h-5 w-5" />
          <BellBadge />
        </button>
        <MobileDrawer
          open={open}
          onOpenChange={setOpen}
          title="Notificações"
          description="O que ainda não foi lido."
        >
          <BellList shownIds={shownIds} onNavigate={close} />
        </MobileDrawer>
        {switcher}
      </>
    );
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="Notificações"
          className="radius-icon relative flex h-8 w-8 items-center justify-center border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Bell className="h-4 w-4" />
          <BellBadge />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-96 gap-1 p-2">
          <p className="px-2 pt-1 pb-2 font-semibold text-sm">Notificações</p>
          <BellList shownIds={shownIds} onNavigate={close} />
        </PopoverContent>
      </Popover>
      {switcher}
    </>
  );
}

// ---------- Home "O que mudou" ----------

const HOME_SHOWN = 4;

export function RecentUpdatesPrototype() {
  const { variant } = useProto();
  const all = useStore();
  // Snapshot on mount: a row read here stays, dimmed, until Home is left or reloaded.
  const [shownIds] = useState(() =>
    all.filter((n) => !n.read).map((n) => n.id),
  );
  const items = all.filter((n) => shownIds.includes(n.id));
  const open = useOpen();
  if (items.length === 0)
    return (
      <section className="surface-panel px-4">
        <AllReadLine text="Nada novo" linkText="Ver notificações" />
      </section>
    );
  const unread = items.filter((n) => !n.read).length;
  const ordered =
    variant === 'B'
      ? [...items.filter((n) => n.action), ...items.filter((n) => !n.action)]
      : items;
  const shown = ordered.slice(0, HOME_SHOWN);
  return (
    <HomeWidget
      title="O que mudou"
      icon={<Bell aria-hidden className="size-4" />}
      tone="notice"
      action={
        <span className="flex items-center gap-3">
          {unread > 0 ? <Badge className="tabular-nums">{unread}</Badge> : null}
          <Link
            to="/app/notifications"
            search={{ variant } as never}
            className="-my-3 inline-flex min-h-11 items-center underline"
          >
            Ver todas
          </Link>
        </span>
      }
    >
      {variant === 'C' ? (
        <div className="grid">
          {shown.map((item) => (
            <BellRowC key={item.id} item={item} onNavigate={() => {}} />
          ))}
        </div>
      ) : (
        <ul className="grid divide-y">
          {shown.map((item) => (
            <li
              key={item.id}
              className={cn(
                'flex items-center gap-3 py-2.5',
                item.read && 'opacity-55',
              )}
            >
              <KindChip item={item} />
              <button
                type="button"
                onClick={() => open(item)}
                className="grid min-w-0 flex-1 text-left hover:underline"
              >
                <span
                  className={cn(
                    'truncate text-sm',
                    !item.read && 'font-semibold',
                  )}
                >
                  {item.title}
                </span>
                <span className="truncate text-muted-foreground text-sm">
                  {item.summary}
                </span>
              </button>
              {variant === 'B' && item.action ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 md:min-h-0"
                  onClick={() => open(item)}
                >
                  {item.action}
                </Button>
              ) : (
                <ActionTag item={item} />
              )}
            </li>
          ))}
          {ordered.length > HOME_SHOWN ? (
            <li className="pt-2.5 text-muted-foreground text-sm">
              e mais {ordered.length - HOME_SHOWN} não lidas
            </li>
          ) : null}
        </ul>
      )}
    </HomeWidget>
  );
}

// ---------- accepted Ministry Invitation, read-only ----------

export function AcceptedInvitationPrototype() {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const navigate = useNavigate();
  const leader = search.aceito === 'lider';
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="dash-chip size-10 shrink-0"
          data-tone="serve"
        >
          <CircleCheck className="size-5" />
        </span>
        <div className="space-y-1">
          <h1 className="text-balance font-semibold text-2xl tracking-tight">
            Você aceitou em 4 de dez. de 2026
          </h1>
          <p className="text-muted-foreground text-sm">
            Convite de Paula Lima para a Recepção.
          </p>
        </div>
      </div>
      <dl className="surface-subtle grid gap-3 p-4 text-sm">
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">Ministério</dt>
          <dd className="font-medium">Recepção</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground">Entra como</dt>
          <dd className="font-medium">
            {leader ? 'Líder do ministério' : 'Voluntário'}
          </dd>
        </div>
        {leader ? null : (
          <div className="grid gap-1">
            <dt className="text-muted-foreground">Funções na escala</dt>
            <dd className="flex flex-wrap gap-1.5">
              <Badge variant="outline">Porta</Badge>
              <Badge variant="outline">Boas-vindas</Badge>
            </dd>
          </div>
        )}
      </dl>
      <Button className="w-full" onClick={() => void navigate({ to: '/app' })}>
        Continuar
        <ArrowRight />
      </Button>
    </div>
  );
}
