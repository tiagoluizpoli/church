// PROTOTYPE (#1378 Swap request screens): throwaway, lives only on prototype/1378-swap-request-screens.
// Three variants of the leader's marker, header count and read → acknowledge → cover/keep panel.
// The requests are fake, laid on the board's first upcoming Assignments; nothing is saved.

import { compareInstants, now, parseInstant } from '@church/time';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  UserRoundCheck,
  UserRoundMinus,
  X,
} from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from 'react';
import { toast } from 'sonner';
import type { PrototypeOption } from '@/components/prototype-switcher';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { CycleBuilderData } from '@/features/scheduling/hooks/use-cycle-builder.types';
import { startsIn } from '@/features/volunteers/lib/assignment-day-label';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

export const LEADER_VARIANTS: PrototypeOption[] = [
  { key: '0', name: 'Hoje (develop)' },
  { key: 'A', name: 'Etiqueta + folha em passos' },
  { key: 'B', name: 'Célula destacada + painel ao lado' },
  { key: 'C', name: 'Faixa + fila embaixo' },
];

const REASONS = [
  'Vou viajar com a família nesse fim de semana e só volto na segunda.',
  'Plantão no hospital caiu justo nesse dia, não consigo trocar.',
  'Meu filho tem apresentação na escola no mesmo horário.',
];

type Status = 'open' | 'acknowledged' | 'covered' | 'kept';
type Step = 'read' | 'decide' | 'keep' | 'picking' | 'cover-message';

interface MockRequest {
  id: string;
  assignmentId: string;
  volunteerName: string;
  eventTitle: string;
  when: string;
  soon: string;
  reason: string;
  raisedAt: string;
  previousKeptAt?: string;
}

interface Ctx {
  variant: string;
  requests: MockRequest[];
  openRequests: MockRequest[];
  status: Record<string, Status>;
  current?: MockRequest;
  step: Step;
  picked?: string | null;
  open: (id: string) => void;
  next: () => void;
  close: () => void;
  setStep: (step: Step) => void;
  acknowledge: () => void;
  keep: () => void;
  startCover: () => void;
  onCoverPicked: (assignmentId: string, name: string | null) => void;
  confirmCover: () => void;
  isCovering: (assignmentId: string) => boolean;
}

const ProtoContext = createContext<Ctx | null>(null);
export const useProtoBoard = () => useContext(ProtoContext);

function useMockRequests(data: CycleBuilderData): MockRequest[] {
  const { churchTimezone: timeZone } = useTimezone();
  return useMemo(() => {
    const at = now();
    const rows = data.events.flatMap((event) =>
      event.eventTimeBlocks.flatMap((block) =>
        block.shifts.flatMap((shift) =>
          shift.assignments
            .filter((assignment) => assignment.volunteerName)
            .map((assignment) => ({ event, shift, assignment })),
        ),
      ),
    );
    const upcoming = rows
      .filter(
        ({ shift }) =>
          compareInstants({
            left: parseInstant({ value: shift.startTime }),
            right: at,
          }) > 0,
      )
      .sort((a, b) => a.shift.startTime.localeCompare(b.shift.startTime));
    // Spread the three requests out so they are not all on one Shift.
    const picks = [
      upcoming[0],
      upcoming[Math.floor(upcoming.length / 3)],
      upcoming[Math.floor((upcoming.length * 2) / 3)],
    ]
      .filter(Boolean)
      .filter(
        (row, index, all) =>
          all.findIndex(
            (other) => other.assignment.id === row.assignment.id,
          ) === index,
      );
    return picks.map(({ event, shift, assignment }, index) => ({
      id: `proto-${index}`,
      assignmentId: assignment.id,
      volunteerName: assignment.volunteerName ?? '',
      eventTitle: event.title,
      when: formatInstantRangeOf({
        start: shift.startTime,
        end: shift.endTime,
        timeZone,
      }),
      soon: startsIn({ startTime: shift.startTime, timeZone }) ?? '',
      reason: REASONS[index % REASONS.length],
      raisedAt: ['ontem · 21:14', 'hoje · 08:02', 'seg · 14:30'][index],
      previousKeptAt: index === 1 ? 'sex, 28 nov' : undefined,
    }));
  }, [data, timeZone]);
}

export function ProtoBoardProvider({
  variant,
  data,
  setCoverAssignmentId,
  children,
}: {
  variant: string;
  data: CycleBuilderData;
  setCoverAssignmentId: (id: string | undefined) => void;
  children: ReactNode;
}) {
  const requests = useMockRequests(data);
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [currentId, setCurrentId] = useState<string>();
  const [step, setStep] = useState<Step>('read');
  const [picked, setPicked] = useState<string | null>();
  const statusOf = (id: string) => status[id] ?? 'open';
  const openRequests = requests.filter(({ id }) =>
    ['open', 'acknowledged'].includes(statusOf(id)),
  );
  const current = requests.find(({ id }) => id === currentId);
  const scrollTo = (request: MockRequest) =>
    document
      .querySelector(`[data-proto-swap="${request.assignmentId}"]`)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const open = (id: string) => {
    const request = requests.find((candidate) => candidate.id === id);
    if (!request) return;
    setCurrentId(id);
    setPicked(undefined);
    setStep(statusOf(id) === 'acknowledged' ? 'decide' : 'read');
    scrollTo(request);
  };
  const resolve = (next: Status) => {
    if (!current) return;
    setStatus((previous) => ({ ...previous, [current.id]: next }));
    setCurrentId(undefined);
  };
  const value: Ctx | null =
    variant === '0'
      ? null
      : {
          variant,
          requests,
          openRequests,
          status: Object.fromEntries(
            requests.map(({ id }) => [id, statusOf(id)]),
          ),
          current,
          step,
          picked,
          open,
          next: () => {
            const index = openRequests.findIndex(({ id }) => id === currentId);
            const target = openRequests[(index + 1) % openRequests.length];
            if (target) open(target.id);
          },
          close: () => setCurrentId(undefined),
          setStep,
          acknowledge: () => {
            if (current)
              setStatus((previous) => ({
                ...previous,
                [current.id]: 'acknowledged',
              }));
            setStep('decide');
          },
          keep: () => {
            resolve('kept');
            toast.success(
              `${current?.volunteerName} continua na escala e recebe sua resposta agora.`,
            );
          },
          startCover: () => {
            if (!current) return;
            setStep('picking');
            setCoverAssignmentId(current.assignmentId);
          },
          onCoverPicked: (_assignmentId, name) => {
            setPicked(name);
            setStep('cover-message');
          },
          confirmCover: () => {
            resolve('covered');
            toast.success(
              picked
                ? `${current?.volunteerName} saiu e ${picked} entrou. Os dois recebem aviso agora.`
                : `${current?.volunteerName} saiu da escala e recebe aviso agora. A vaga ficou aberta.`,
            );
          },
          isCovering: (assignmentId) =>
            step === 'picking' && current?.assignmentId === assignmentId,
        };
  return (
    <ProtoContext.Provider value={value}>{children}</ProtoContext.Provider>
  );
}

// ─── Marker on the Assignment chip ───

export function ProtoMarker({ assignmentId }: { assignmentId: string }) {
  const ctx = useProtoBoard();
  const request = ctx?.openRequests.find(
    (candidate) => candidate.assignmentId === assignmentId,
  );
  if (!ctx || !request) return null;
  const seen = ctx.status[request.id] === 'acknowledged';
  const label = `Pedido de troca de ${request.volunteerName}`;
  if (ctx.variant === 'A')
    return (
      <button
        type="button"
        aria-label={label}
        onClick={() => ctx.open(request.id)}
        className={cn(
          'radius-control inline-flex items-center gap-1 border px-1.5 py-0.5 font-medium text-[11px] leading-none',
          seen
            ? 'border-sky-600/40 bg-sky-500/15 text-sky-900 dark:text-sky-100'
            : 'border-amber-600/50 bg-amber-400/25 text-amber-950 dark:text-amber-100',
        )}
      >
        <ArrowLeftRight className="size-3" />
        {seen ? 'Visto' : 'Troca'} · {request.soon}
      </button>
    );
  if (ctx.variant === 'B')
    return (
      <button
        type="button"
        aria-label={label}
        onClick={() => ctx.open(request.id)}
        className="absolute -top-2 -right-2 z-10 rounded-full bg-amber-500 px-1.5 py-0.5 font-semibold text-[10px] text-white shadow"
      >
        {request.soon}
      </button>
    );
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => ctx.open(request.id)}
      className="inline-flex items-center gap-1 text-amber-700 text-xs dark:text-amber-300"
    >
      <ArrowLeftRight className="size-3.5" />
      <span className="font-medium">{request.soon}</span>
    </button>
  );
}

/** Variant B outlines the whole Assignment; C draws a left stripe. */
export function ProtoMarkerFrame({
  assignmentId,
  children,
}: {
  assignmentId: string;
  children: ReactNode;
}) {
  const ctx = useProtoBoard();
  const request = ctx?.openRequests.find(
    (candidate) => candidate.assignmentId === assignmentId,
  );
  const active = ctx?.current?.assignmentId === assignmentId;
  return (
    <span
      data-proto-swap={request ? assignmentId : undefined}
      className={cn(
        'relative inline-flex items-center gap-1',
        request &&
          ctx?.variant === 'B' &&
          'radius-control bg-amber-400/15 p-0.5 ring-2 ring-amber-500',
        request && ctx?.variant === 'C' && 'border-amber-500 border-l-4 pl-1',
        active && 'outline-2 outline-primary outline-offset-2',
      )}
    >
      {children}
    </span>
  );
}

// ─── Header count ───

export function ProtoHeaderCount() {
  const ctx = useProtoBoard();
  if (!ctx || ctx.variant === 'B' || ctx.openRequests.length === 0) return null;
  return (
    <button
      type="button"
      onClick={ctx.next}
      className="radius-surface flex items-center gap-2 border border-amber-500/60 bg-amber-400/20 px-3 py-1.5 text-sm hover:bg-amber-400/30"
    >
      <span className="text-amber-950 text-xs dark:text-amber-100">
        Pedidos de troca
      </span>
      <span className="font-semibold text-xs">{ctx.openRequests.length}</span>
      <span className="text-xs underline underline-offset-2">Ver próximo</span>
      <ChevronRight className="size-3.5" />
    </button>
  );
}

/** Variant B: a strip above the board instead of a chip. */
export function ProtoBanner() {
  const ctx = useProtoBoard();
  if (!ctx || ctx.variant !== 'B' || ctx.openRequests.length === 0) return null;
  const [first] = ctx.openRequests;
  return (
    <div className="radius-surface flex flex-wrap items-center justify-between gap-3 border border-amber-500/50 bg-amber-400/15 px-4 py-2.5">
      <p className="text-sm">
        <ArrowLeftRight className="mr-1.5 inline size-4 align-text-bottom" />
        <span className="font-semibold">
          {ctx.openRequests.length}{' '}
          {ctx.openRequests.length === 1
            ? 'pedido de troca aberto'
            : 'pedidos de troca abertos'}
        </span>
        <span className="text-muted-foreground">
          {' '}
          · o mais próximo: {first.volunteerName}, {first.soon}
        </span>
      </p>
      <Button size="sm" onClick={ctx.next}>
        Abrir próximo
      </Button>
    </div>
  );
}

// ─── The request: read → acknowledge → cover/keep ───

function Facts({ request }: { request: MockRequest }) {
  return (
    <dl className="space-y-2.5 text-sm">
      <div>
        <dt className="text-muted-foreground text-xs">Quem pediu</dt>
        <dd className="font-medium">{request.volunteerName}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground text-xs">Escala</dt>
        <dd>
          {request.eventTitle} · {request.when} ·{' '}
          <span className="font-medium text-amber-700 dark:text-amber-300">
            {request.soon}
          </span>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground text-xs">
          Motivo · pedido {request.raisedAt}
        </dt>
        <dd className="border-l-2 pl-3 italic">{request.reason}</dd>
      </div>
      {request.previousKeptAt ? (
        <div className="text-muted-foreground text-xs">
          Você já manteve um pedido dele nesta escala em{' '}
          {request.previousKeptAt}.
        </div>
      ) : null}
    </dl>
  );
}

function Message({ id, label }: { id: string; label: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea id={id} rows={2} placeholder="Opcional" />
    </div>
  );
}

/** The step's body and its buttons, shared by every variant's container. */
function StepBody({ ctx, compact }: { ctx: Ctx; compact?: boolean }) {
  const request = ctx.current;
  if (!request) return null;
  const first = request.volunteerName.split(' ')[0];
  const size = compact ? 'sm' : 'touch';
  const row = 'flex flex-wrap justify-end gap-2 pt-2';
  if (ctx.step === 'read')
    return (
      <div className="space-y-3">
        <Facts request={request} />
        <div className={row}>
          <Button variant="outline" size={size} onClick={ctx.close}>
            Depois
          </Button>
          <Button size={size} onClick={ctx.acknowledge}>
            <Eye /> Vi o pedido
          </Button>
        </div>
        <p className="text-muted-foreground text-xs">
          {first} vê na tela da escala que você viu o pedido.
        </p>
      </div>
    );
  if (ctx.step === 'decide')
    return (
      <div className="space-y-3">
        {compact ? null : <Facts request={request} />}
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={ctx.startCover}
            className="radius-surface flex flex-col items-start gap-1 border p-3 text-left hover:border-primary hover:bg-primary/5"
          >
            <span className="flex items-center gap-2 font-medium">
              <UserRoundMinus className="size-4" /> Tirar {first} da escala
            </span>
            <span className="text-muted-foreground text-xs">
              Escolha quem entra no lugar, ou deixe a vaga aberta.
            </span>
          </button>
          <button
            type="button"
            onClick={() => ctx.setStep('keep')}
            className="radius-surface flex flex-col items-start gap-1 border p-3 text-left hover:border-primary hover:bg-primary/5"
          >
            <span className="flex items-center gap-2 font-medium">
              <UserRoundCheck className="size-4" /> Manter {first}
            </span>
            <span className="text-muted-foreground text-xs">
              {first} continua escalado e recebe sua resposta.
            </span>
          </button>
        </div>
      </div>
    );
  if (ctx.step === 'keep')
    return (
      <div className="space-y-3">
        <Message id="proto-keep" label={`Mensagem para ${first}`} />
        <div className={row}>
          <Button
            variant="outline"
            size={size}
            onClick={() => ctx.setStep('decide')}
          >
            Voltar
          </Button>
          <Button size={size} onClick={ctx.keep}>
            Manter na escala
          </Button>
        </div>
      </div>
    );
  if (ctx.step === 'picking')
    return (
      <p className="text-sm">
        Escolha no seletor quem entra no lugar de {first}, ou use{' '}
        <span className="font-medium">Só tirar</span>.
      </p>
    );
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {ctx.picked ? (
          <>
            <span className="font-medium">{first}</span> sai,{' '}
            <span className="font-medium">{ctx.picked}</span> entra.
          </>
        ) : (
          <>
            <span className="font-medium">{first}</span> sai e a vaga fica
            aberta.
          </>
        )}
      </p>
      <Message id="proto-cover-requester" label={`Mensagem para ${first}`} />
      {ctx.picked ? (
        <Message
          id="proto-cover-new"
          label={`Mensagem para ${ctx.picked.split(' ')[0]}`}
        />
      ) : null}
      <p className="text-muted-foreground text-xs">
        O aviso sai na hora, fora do “Enviar atualizações”.
      </p>
      <div className={row}>
        <Button
          variant="outline"
          size={size}
          onClick={() => ctx.setStep('decide')}
        >
          Voltar
        </Button>
        <Button size={size} onClick={ctx.confirmCover}>
          Confirmar troca
        </Button>
      </div>
    </div>
  );
}

const stepTitle = (ctx: Ctx) => {
  const name = ctx.current?.volunteerName.split(' ')[0] ?? '';
  return {
    read: `Pedido de troca de ${name}`,
    decide: 'O que fazer?',
    keep: `Manter ${name} na escala`,
    picking: 'Escolha quem entra',
    'cover-message': 'Confirmar troca',
  }[ctx.step];
};

export function ProtoPanel() {
  const ctx = useProtoBoard();
  if (!ctx?.current) return null;
  // While the picker is open, A and C get out of its way: a thin hint bar instead.
  if (ctx.step === 'picking' && ctx.variant !== 'B')
    return (
      <div className="fixed inset-x-0 bottom-16 z-50 mx-auto flex w-fit items-center gap-3 rounded-full border bg-background px-4 py-2 shadow-lg">
        <StepBody ctx={ctx} compact />
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => ctx.setStep('decide')}
        >
          <X />
        </Button>
      </div>
    );
  if (ctx.variant === 'A')
    return (
      <ResponsiveFormSurface
        open
        onOpenChange={(open) => !open && ctx.close()}
        title={stepTitle(ctx)}
      >
        <StepBody ctx={ctx} />
      </ResponsiveFormSurface>
    );
  if (ctx.variant === 'B')
    return (
      <aside className="radius-surface fixed top-24 right-4 z-40 w-[22rem] space-y-3 border bg-background p-4 shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-semibold">{stepTitle(ctx)}</h2>
          <Button variant="ghost" size="icon-xs" onClick={ctx.close}>
            <X />
          </Button>
        </div>
        {ctx.step !== 'read' && ctx.step !== 'decide' ? (
          <Facts request={ctx.current} />
        ) : null}
        <StepBody ctx={ctx} />
      </aside>
    );
  return <QueueDock ctx={ctx} />;
}

/** Variant C: a dock at the bottom that pages through the open requests. */
function QueueDock({ ctx }: { ctx: Ctx }) {
  const [expanded, setExpanded] = useState(true);
  const request = ctx.current;
  if (!request) return null;
  const index = ctx.openRequests.findIndex(({ id }) => id === request.id);
  const go = (delta: number) => {
    const list = ctx.openRequests;
    const target = list[(index + delta + list.length) % list.length];
    if (target) ctx.open(target.id);
  };
  return (
    <div className="fixed inset-x-0 bottom-16 z-40 mx-auto w-[min(48rem,calc(100%-2rem))] rounded-xl border border-amber-500/50 bg-background shadow-2xl">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <Button variant="ghost" size="icon-xs" onClick={() => go(-1)}>
          <ChevronLeft />
        </Button>
        <span className="text-muted-foreground text-xs tabular-nums">
          {index + 1} de {ctx.openRequests.length}
        </span>
        <Button variant="ghost" size="icon-xs" onClick={() => go(1)}>
          <ChevronRight />
        </Button>
        <p className="min-w-0 flex-1 truncate text-sm">
          <span className="font-medium">{request.volunteerName}</span>
          <span className="text-muted-foreground">
            {' '}
            · {request.eventTitle} · {request.when} ·{' '}
          </span>
          <span className="font-medium text-amber-700 dark:text-amber-300">
            {request.soon}
          </span>
        </p>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? <ChevronDown /> : <ChevronUp />}
        </Button>
        <Button variant="ghost" size="icon-xs" onClick={ctx.close}>
          <X />
        </Button>
      </div>
      {expanded ? (
        <div className="space-y-3 p-4">
          <StepBody ctx={ctx} compact />
        </div>
      ) : null}
    </div>
  );
}
