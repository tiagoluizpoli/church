// PROTOTYPE (#1411 Notifications screens): throwaway, lives only on prototype/1411-notifications-screens.
// Variant A (Tabela por dia), picked by the owner and polished after the critique; B and C were dropped.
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
  CheckCheck,
  ChevronDown,
  CircleCheck,
  MailOpen,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { DatePickerField } from '@/components/date-picker-field';
import { MobileDrawer } from '@/components/mobile-drawer';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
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
  AllReadLineProps,
  ApplyFiltersInput,
  BellRowProps,
  BuildRowsInput,
  EmptyFilteredProps,
  KindLookResult,
  ListHeaderProps,
  OpenAreaProps,
  ProtoCategory,
  ProtoFilters,
  ProtoFiltersProps,
  ProtoItemProps,
  ProtoListProps,
  ProtoNotification,
  ProtoRow,
  ProtoSurfaceProps,
  RowButtonsProps,
  SeeAllProps,
  TitleProps,
} from '@/features/notifications/components/notifications.prototype.types';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

const VARIANTS = [{ key: 'A', name: 'Tabela por dia' }];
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

/** Opening marks read and goes straight to the target. */
function useOpen() {
  const navigate = useNavigate();
  return (item: ProtoNotification) => {
    markRead(item.id);
    void navigate({ href: item.target });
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

/** The kind's coloured chip; the unread dot sits on its corner. */
function KindChip({ item }: ProtoItemProps) {
  const { Icon, tone } = kindLook(item.category);
  return (
    <span
      aria-hidden
      className="dash-chip relative size-9! shrink-0"
      data-tone={tone}
    >
      <Icon className="size-4.5" />
      {!item.read ? (
        <span className="absolute -top-1 -right-1 size-3 rounded-full bg-primary ring-2 ring-card" />
      ) : null}
    </span>
  );
}

/** The fixed verb for a kind that needs the person. Read-only look; it sits inside the row's click. */
function ActionTag({ item }: ProtoItemProps) {
  if (!item.action) return null;
  return (
    <span className="radius-control inline-flex h-6 shrink-0 items-center gap-1 bg-primary/10 px-2 font-semibold text-primary text-xs">
      {item.action}
      <ArrowRight aria-hidden className="size-3" />
    </span>
  );
}

const hasMore = (item: ProtoNotification) =>
  item.details.length > 0 || item.message != null;

/** "10:42" today, "Ontem, 21:10" or "Terça, 19:00" before. */
function whenLabel(item: ProtoNotification) {
  if (item.day === 'Hoje') return item.time;
  return `${item.day.split(',')[0]}, ${item.time}`;
}

const LABEL_TONE: Record<string, string> = {
  Adicionado: 'text-emerald-700 dark:text-emerald-400',
  Removido: 'text-destructive',
  Alterado: 'text-amber-700 dark:text-amber-400',
};

/** The full text, one line per Shift or change; never capped. */
function DetailBody({ item }: ProtoItemProps) {
  const labelled = item.details.some((line) => line.label);
  return (
    <div className="grid gap-1.5 text-sm">
      {item.details.map((line) => (
        <div key={line.text} className="flex flex-wrap gap-x-3 gap-y-0.5">
          {labelled ? (
            <span
              className={cn(
                'w-24 shrink-0 font-semibold text-xs leading-5',
                line.label ? LABEL_TONE[line.label] : 'text-muted-foreground',
              )}
            >
              {line.label}
            </span>
          ) : null}
          <span className="tabular-nums">{line.text}</span>
        </div>
      ))}
      {item.message ? (
        <p className="text-pretty text-muted-foreground">{item.message}</p>
      ) : null}
    </div>
  );
}

/** The row's click target: title, summary and tag all open the notification. */
function OpenArea({ item, onNavigate, className, children }: OpenAreaProps) {
  const open = useOpen();
  return (
    <button
      type="button"
      onClick={() => {
        onNavigate?.();
        open(item);
      }}
      className={cn(
        'group/open radius-control min-h-11 min-w-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      {!item.read ? <span className="sr-only">Não lida: </span> : null}
      {children}
    </button>
  );
}

function Title({ item, clamp }: TitleProps) {
  return (
    <span
      className={cn(
        'text-foreground group-hover/open:underline',
        clamp ? 'line-clamp-2 text-base' : 'truncate text-sm',
        item.read ? 'font-medium' : 'font-semibold',
      )}
    >
      {item.title}
    </span>
  );
}

function RowButtons({ item, expanded, onToggle }: RowButtonsProps) {
  const size = 'size-11 md:size-9';
  return (
    <span className="flex items-center justify-end gap-1">
      {hasMore(item) ? (
        <Button
          type="button"
          variant="ghost"
          className={size}
          aria-expanded={expanded}
          aria-label={expanded ? 'Recolher detalhes' : 'Ver detalhes'}
          onClick={() => {
            if (!expanded) markRead(item.id);
            onToggle(item.id);
          }}
        >
          <ChevronDown
            className={cn(
              'size-5 transition-transform',
              expanded && 'rotate-180',
            )}
          />
        </Button>
      ) : (
        <span className={size} />
      )}
      {!item.read ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                className={size}
                aria-label="Marcar como lida"
                onClick={() => markRead(item.id)}
              >
                <MailOpen className="size-5" />
              </Button>
            }
          />
          <TooltipContent>Marcar como lida</TooltipContent>
        </Tooltip>
      ) : (
        <span className={size} />
      )}
    </span>
  );
}

function applyFilters({ items, filters }: ApplyFiltersInput) {
  return items.filter(
    (n) =>
      (!filters.unreadOnly || !n.read) &&
      (!filters.category || n.category === filters.category) &&
      (!filters.ministry || n.ministry === filters.ministry) &&
      (!filters.from || n.date >= filters.from) &&
      (!filters.to || n.date <= filters.to),
  );
}

function buildRows({ items, expanded }: BuildRowsInput) {
  const rows: ProtoRow[] = [];
  let day = '';
  for (const item of items) {
    if (item.day !== day) {
      day = item.day;
      rows.push({ type: 'day', id: `day-${day}`, label: day });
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

// ---------- filters ----------

const ANY = '__any';
const FIELD = 'flex flex-col gap-1.5';
const TRIGGER = 'min-h-11 w-full md:min-h-0 md:w-48';
const NO_FILTERS: ProtoFilters = { unreadOnly: false };

const activeCount = (filters: ProtoFilters) =>
  [filters.category, filters.ministry, filters.from ?? filters.to].filter(
    Boolean,
  ).length;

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
    <fieldset className={FIELD}>
      <legend id="proto-filter-period" className="mb-1.5 text-xs leading-none">
        Período
      </legend>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 md:w-40 md:flex-none">
          <DatePickerField
            id="proto-filter-from"
            aria-labelledby="proto-filter-period"
            placeholder="De"
            value={filters.from ?? ''}
            maxDate={filters.to}
            onChange={(from) =>
              onChange({ ...filters, from: from || undefined })
            }
            onClear={() => onChange({ ...filters, from: undefined })}
          />
        </div>
        <span className="text-muted-foreground text-sm">até</span>
        <div className="min-w-0 flex-1 md:w-40 md:flex-none">
          <DatePickerField
            id="proto-filter-to"
            aria-labelledby="proto-filter-period"
            placeholder="Até"
            value={filters.to ?? ''}
            minDate={filters.from}
            onChange={(to) => onChange({ ...filters, to: to || undefined })}
            onClear={() => onChange({ ...filters, to: undefined })}
          />
        </div>
      </div>
    </fieldset>
  );
}

function UnreadToggle({ filters, onChange }: ProtoFiltersProps) {
  return (
    <div className="flex min-h-11 items-center gap-2 md:min-h-9">
      <Switch
        id="proto-filter-unread"
        checked={filters.unreadOnly}
        onCheckedChange={(checked) =>
          onChange({ ...filters, unreadOnly: checked })
        }
      />
      <Label htmlFor="proto-filter-unread" className="text-sm">
        Só não lidas
      </Label>
    </div>
  );
}

function ClearFilters({ filters, onChange }: ProtoFiltersProps) {
  if (activeCount(filters) === 0) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      className="min-h-11 md:min-h-9"
      onClick={() =>
        onChange({ ...NO_FILTERS, unreadOnly: filters.unreadOnly })
      }
    >
      Limpar filtros
    </Button>
  );
}

/** Desktop: one bar. Phone: Só não lidas stays out, the rest sit behind Filtros. */
function FilterBar(props: ProtoFiltersProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [open, setOpen] = useState(false);
  const count = activeCount(props.filters);
  if (isDesktop)
    return (
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <CategorySelect {...props} />
        <MinistrySelect {...props} />
        <PeriodFields {...props} />
        <UnreadToggle {...props} />
        <ClearFilters {...props} />
      </div>
    );
  return (
    <div className="flex items-center justify-between gap-3">
      <UnreadToggle {...props} />
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        <SlidersHorizontal />
        Filtros
        {count > 0 ? (
          <Badge className="tabular-nums" aria-label={`${count} ativos`}>
            {count}
          </Badge>
        ) : null}
      </Button>
      <MobileDrawer
        open={open}
        onOpenChange={setOpen}
        title="Filtros"
        description="Escolha o que mostrar."
      >
        <div className="grid gap-4 pb-2">
          <CategorySelect {...props} />
          <MinistrySelect {...props} />
          <PeriodFields {...props} />
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={count === 0}
              onClick={() =>
                props.onChange({
                  ...NO_FILTERS,
                  unreadOnly: props.filters.unreadOnly,
                })
              }
            >
              Limpar
            </Button>
            <Button
              type="button"
              className="min-h-11"
              onClick={() => setOpen(false)}
            >
              Ver notificações
            </Button>
          </div>
        </div>
      </MobileDrawer>
    </div>
  );
}

function ListHeader({ items }: ListHeaderProps) {
  const all = useStore();
  const unread = all.filter((n) => !n.read).length;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {unread === 0
          ? 'Tudo lido'
          : `${unread} ${unread === 1 ? 'não lida' : 'não lidas'}`}
        {items.length !== all.length ? ` · mostrando ${items.length}` : ''}
      </p>
      <Button
        type="button"
        variant="ghost"
        disabled={unread === 0}
        onClick={markAllRead}
        className="-mr-2 min-h-11 md:min-h-9"
      >
        <CheckCheck />
        Marcar todas como lidas
      </Button>
    </div>
  );
}

function EmptyFiltered({ onClear }: EmptyFilteredProps) {
  return (
    <div className="space-y-2 py-6 text-center" role="status">
      <p className="text-muted-foreground">
        Nenhuma notificação com esses filtros.
      </p>
      <Button type="button" variant="outline" onClick={onClear}>
        Limpar filtros
      </Button>
    </div>
  );
}

// ---------- the page ----------

function DayTable({ items, expanded, onToggle }: ProtoListProps) {
  const rows = buildRows({ items, expanded });
  const columns: DataTableColumn[] = [
    { id: 'kind', name: 'Tipo', hideName: true },
    { id: 'notification', name: 'Notificação', isRowHeader: true },
    { id: 'when', name: 'Quando', hideName: true },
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
          ? 'bg-muted hover:bg-muted'
          : item.type === 'detail'
            ? 'bg-muted/50 hover:bg-muted/50'
            : undefined
      }
      renderCell={({ item: row, column }) => {
        if (row.type === 'day')
          return (
            <span className="font-semibold text-foreground/80 text-sm">
              {row.label}
            </span>
          );
        if (row.type === 'detail')
          // Lines up with the title column (chip cell plus cell padding); measured, not derived.
          return (
            <div className="py-1.5 pl-[5.3rem]">
              <DetailBody item={row.item} />
            </div>
          );
        const { item } = row;
        if (column.id === 'kind') return <KindChip item={item} />;
        if (column.id === 'notification')
          return (
            <OpenArea
              item={item}
              className="flex w-full max-w-[56rem] items-center gap-3"
            >
              <Title item={item} />
              <span className="min-w-0 flex-1 truncate text-muted-foreground text-sm">
                {item.summary}
              </span>
              <ActionTag item={item} />
            </OpenArea>
          );
        if (column.id === 'when')
          return (
            <span className="whitespace-nowrap text-muted-foreground text-sm tabular-nums">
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
            <p className="pt-3 pb-1 font-semibold text-foreground/80 text-sm">
              {row.label}
            </p>
          );
        const { item } = row;
        return (
          <div className="surface-subtle grid gap-3 p-3">
            <div className="flex items-start gap-3">
              <KindChip item={item} />
              <OpenArea item={item} className="grid flex-1 gap-1">
                <Title item={item} clamp />
                <span className="line-clamp-2 text-pretty text-muted-foreground text-sm">
                  {item.summary}
                </span>
                <span className="flex items-center gap-2 text-muted-foreground text-sm tabular-nums">
                  {item.time}
                  <ActionTag item={item} />
                </span>
              </OpenArea>
            </div>
            {expanded.has(item.id) ? (
              <div className="border-t pt-3">
                <DetailBody item={item} />
              </div>
            ) : null}
            {hasMore(item) || !item.read ? (
              <div className="-mx-1 -mb-1 flex justify-end border-t pt-1">
                <RowButtons
                  item={item}
                  expanded={expanded.has(item.id)}
                  onToggle={onToggle}
                />
              </div>
            ) : null}
          </div>
        );
      }}
    />
  );
}

export function NotificationsPagePrototype() {
  const all = useStore();
  const [filters, setFilters] = useState<ProtoFilters>(NO_FILTERS);
  const { expanded, toggle } = useExpanded();
  const items = applyFilters({ items: all, filters });
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title="Notificações"
        description="Avisos sobre suas escalas, disponibilidade, trocas e ministérios. Toque em um para ir direto ao assunto."
      />
      <FilterBar filters={filters} onChange={setFilters} />
      <Card className="surface-panel">
        <CardContent className="grid gap-2">
          <ListHeader items={items} />
          {items.length === 0 ? (
            <EmptyFiltered onClear={() => setFilters(NO_FILTERS)} />
          ) : (
            <DayTable items={items} expanded={expanded} onToggle={toggle} />
          )}
        </CardContent>
      </Card>
    </WorkspacePage>
  );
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

function AllReadLine({ text, linkText, onNavigate }: AllReadLineProps) {
  return (
    <p className="flex min-h-11 items-center justify-center gap-2 text-muted-foreground text-sm">
      <CircleCheck className="size-4" aria-hidden />
      {text} ·
      <Link
        to="/app/notifications"
        onClick={onNavigate}
        className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
      >
        {linkText}
      </Link>
    </p>
  );
}

function SeeAll({ onNavigate }: SeeAllProps) {
  return (
    <Link
      to="/app/notifications"
      onClick={onNavigate}
      className="flex min-h-11 items-center justify-center border-t font-medium text-primary text-sm hover:underline"
    >
      Ver todas
    </Link>
  );
}

/** Chip, then title (up to 2 lines), summary (up to 2 lines) and "when · tag"; the whole row opens it. */
function NotificationRow({ item, onNavigate }: BellRowProps) {
  return (
    <div
      className={cn(
        'radius-control flex gap-3 px-2 py-2.5 hover:bg-accent',
        item.read && 'opacity-60',
      )}
    >
      <KindChip item={item} />
      <OpenArea
        item={item}
        onNavigate={onNavigate}
        className="grid flex-1 gap-0.5"
      >
        <Title item={item} clamp />
        <span className="line-clamp-2 text-pretty text-muted-foreground text-sm">
          {item.summary}
        </span>
        <span className="mt-0.5 flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
          {whenLabel(item)}
          <ActionTag item={item} />
        </span>
      </OpenArea>
    </div>
  );
}

function BellList({ shownIds, onNavigate }: ProtoSurfaceProps) {
  const all = useStore();
  const items = all.filter((n) => shownIds.includes(n.id));
  if (items.length === 0)
    return (
      <AllReadLine
        text="Tudo lido"
        linkText="Ver todas"
        onNavigate={onNavigate}
      />
    );
  return (
    <div className="grid">
      <div className="grid max-h-[min(32rem,65vh)] overflow-y-auto overscroll-contain">
        {items.map((item) => (
          <NotificationRow key={item.id} item={item} onNavigate={onNavigate} />
        ))}
      </div>
      <SeeAll onNavigate={onNavigate} />
    </div>
  );
}

function BellBadge() {
  const unread = useStore().filter((n) => !n.read).length;
  if (unread === 0) return null;
  return (
    <Badge className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center px-1 text-xs tabular-nums">
      {unread}
    </Badge>
  );
}

export function NotificationBellPrototype() {
  const [open, setOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const { state } = useProto();
  const shownIds = useShown(open);
  const unread = useStore().filter((n) => !n.read).length;
  useEffect(() => resetStore(state === 'lido'), [state]);
  const close = () => setOpen(false);
  const label =
    unread > 0 ? `Notificações, ${unread} não lidas` : 'Notificações';
  const switcher = <PrototypeSwitcher variants={VARIANTS} states={STATES} />;
  if (!isDesktop)
    return (
      <>
        <button
          type="button"
          aria-label={label}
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
          description="O que você ainda não leu."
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
          aria-label={label}
          className="radius-icon relative flex h-8 w-8 items-center justify-center border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          <Bell className="h-4 w-4" />
          <BellBadge />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-96 gap-0 p-2">
          <p className="px-2 pt-1 pb-2 font-semibold">Notificações</p>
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
  const all = useStore();
  // Snapshot on mount: a row read here stays, dimmed, until Home is left or reloaded.
  const [shownIds] = useState(() =>
    all.filter((n) => !n.read).map((n) => n.id),
  );
  const items = all.filter((n) => shownIds.includes(n.id));
  if (items.length === 0)
    return (
      <section className="surface-panel px-4">
        <AllReadLine text="Nada novo" linkText="Ver notificações" />
      </section>
    );
  const unread = items.filter((n) => !n.read).length;
  const shown = items.slice(0, HOME_SHOWN);
  return (
    <HomeWidget
      title="O que mudou"
      icon={<Bell aria-hidden className="size-4" />}
      tone="notice"
      action={
        <span className="flex items-center gap-3">
          {unread > 0 ? (
            <Badge className="tabular-nums" aria-label={`${unread} não lidas`}>
              {unread}
            </Badge>
          ) : null}
          <Link
            to="/app/notifications"
            className="-my-3 inline-flex min-h-11 items-center underline"
          >
            Ver todas
          </Link>
        </span>
      }
    >
      <ul className="-mx-2 grid divide-y">
        {shown.map((item) => (
          <li key={item.id}>
            <NotificationRow item={item} onNavigate={() => {}} />
          </li>
        ))}
        {items.length > HOME_SHOWN ? (
          <li className="px-2 pt-2.5 text-muted-foreground text-sm">
            e mais {items.length - HOME_SHOWN} não lidas
          </li>
        ) : null}
      </ul>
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
          className="dash-chip size-11! shrink-0"
          data-tone="serve"
        >
          <CircleCheck className="size-5" />
        </span>
        <div className="space-y-1">
          <h1 className="text-balance font-semibold text-2xl tracking-tight">
            Você aceitou em 4 de dez. de 2026
          </h1>
          <p className="text-muted-foreground">
            Convite de Paula Lima para a Recepção.
          </p>
        </div>
      </div>
      <dl className="surface-subtle grid gap-4 p-4">
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground text-sm">Ministério</dt>
          <dd className="font-medium">Recepção</dd>
        </div>
        <div className="grid gap-0.5">
          <dt className="text-muted-foreground text-sm">Entra como</dt>
          <dd className="font-medium">
            {leader ? 'Líder do ministério' : 'Voluntário'}
          </dd>
        </div>
        {leader ? null : (
          <div className="grid gap-1.5">
            <dt className="text-muted-foreground text-sm">Funções na escala</dt>
            <dd className="flex flex-wrap gap-2">
              <Badge variant="outline" className="h-7 px-2.5 text-sm">
                Porta
              </Badge>
              <Badge variant="outline" className="h-7 px-2.5 text-sm">
                Boas-vindas
              </Badge>
            </dd>
          </div>
        )}
      </dl>
      <Button
        className="min-h-11 w-full"
        onClick={() => void navigate({ to: '/app' })}
      >
        Continuar
        <ArrowRight />
      </Button>
    </div>
  );
}
