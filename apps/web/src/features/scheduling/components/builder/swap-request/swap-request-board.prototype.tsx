// PROTOTYPE (#1402 Leader's Swap request panel): throwaway, lives only on prototype/1402-leader-swap-panel.
// Builds on #1378 (variant A won: "Troca · em N dias" tag + "Ver próximo" button).
// Question: how the leader reads a request and covers it from the volunteer list on the right.
// Three containers for the same flow: A dialog → rail, B everything in the rail, C balloon on the chip.
// The requests are fake, laid on the board's first upcoming Assignments; nothing is saved.

import { compareInstants, now, parseInstant } from '@church/time';
import {
  ArrowLeftRight,
  ChevronRight,
  Eye,
  Info,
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import type { CycleBuilderData } from '@/features/scheduling/hooks/use-cycle-builder.types';
import { startsIn } from '@/features/volunteers/lib/assignment-day-label';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

export const LEADER_VARIANTS: PrototypeOption[] = [
  { key: '0', name: 'Hoje (develop)' },
  { key: 'A', name: 'Janela, depois a lista' },
  { key: 'B', name: 'Tudo na lista da direita' },
  { key: 'C', name: 'Balão na escala' },
];

const ME = 'Natália';

const REASONS = [
  'Vou viajar com a família nesse fim de semana e só volto na segunda.',
  'Plantão no hospital caiu justo nesse dia, não consigo trocar.',
  'Meu filho tem apresentação na escola no mesmo horário.',
];

type Status = 'open' | 'covered' | 'kept';
type Step = 'request' | 'keep' | 'covering' | 'confirm';

interface MockRequest {
  id: string;
  assignmentId: string;
  volunteerName: string;
  roleLabel: string;
  eventTitle: string;
  when: string;
  soon: string;
  reason: string;
  raisedAt: string;
  previousKeptAt?: string;
}

interface Ctx {
  variant: string;
  openRequests: MockRequest[];
  current?: MockRequest;
  step: Step;
  /** undefined = nobody picked yet, null = leave the spot open. */
  picked?: string | null;
  lookingBy: (id: string) => string | undefined;
  toggleLooking: () => void;
  open: (id: string) => void;
  next: () => void;
  close: () => void;
  setStep: (step: Step) => void;
  keep: () => void;
  startCover: () => void;
  onCoverPicked: (name: string | null) => void;
  confirmCover: () => void;
  /** The Assignment whose spot the rail is listing candidates for. */
  coverAssignmentId?: string;
  isCovering: (assignmentId: string) => boolean;
  /** What the chip shows after a confirmed cover: the new name, or null for an open spot. */
  coveredAs: (assignmentId: string) => string | null | undefined;
}

const ProtoContext = createContext<Ctx | null>(null);
export const useProtoBoard = () => useContext(ProtoContext);

const firstName = (name: string) => name.split(' ')[0];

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
    return picks.map(({ event, shift, assignment }, index) => {
      const requirement = shift.requirements.find(
        ({ id }) => id === assignment.shiftRequirementId,
      );
      const role = data.roles.find(({ id }) => id === assignment.roleId);
      return {
        id: `proto-${index}`,
        assignmentId: assignment.id,
        volunteerName: assignment.volunteerName ?? '',
        roleLabel: [requirement?.sectorName, role?.name]
          .filter(Boolean)
          .join(' · '),
        eventTitle: event.title,
        when: formatInstantRangeOf({
          start: shift.startTime,
          end: shift.endTime,
          timeZone,
        }),
        soon: startsIn({ startTime: shift.startTime, timeZone }) ?? '',
        reason: REASONS[index % REASONS.length],
        raisedAt: ['ontem às 21:14', 'hoje às 08:02', 'segunda às 14:30'][
          index
        ],
        previousKeptAt: index === 1 ? 'sex, 28 nov' : undefined,
      };
    });
  }, [data, timeZone]);
}

export function ProtoBoardProvider({
  variant,
  data,
  children,
}: {
  variant: string;
  data: CycleBuilderData;
  children: ReactNode;
}) {
  const requests = useMockRequests(data);
  const [status, setStatus] = useState<Record<string, Status>>({});
  // proto-2 starts marked by another leader, so the shared mark can be seen.
  const [looking, setLooking] = useState<Record<string, string | undefined>>({
    'proto-2': 'Carlos',
  });
  const [covered, setCovered] = useState<Record<string, string | null>>({});
  const [currentId, setCurrentId] = useState<string>();
  const [step, setStep] = useState<Step>('request');
  const [picked, setPicked] = useState<string | null>();
  const openRequests = requests.filter(
    ({ id }) => (status[id] ?? 'open') === 'open',
  );
  const current = requests.find(({ id }) => id === currentId);
  const scrollTo = (selector: string) =>
    document
      .querySelector(selector)
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const open = (id: string) => {
    const request = requests.find((candidate) => candidate.id === id);
    if (!request) return;
    setCurrentId(id);
    setPicked(undefined);
    setStep('request');
    scrollTo(`[data-proto-swap="${request.assignmentId}"]`);
    if (variant === 'B') scrollTo('[data-testid="volunteer-pool"]');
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
          openRequests,
          current,
          step,
          picked,
          lookingBy: (id) => looking[id],
          toggleLooking: () => {
            if (!current) return;
            setLooking((previous) => ({
              ...previous,
              [current.id]: previous[current.id] === ME ? undefined : ME,
            }));
          },
          open,
          next: () => {
            const index = openRequests.findIndex(({ id }) => id === currentId);
            const target = openRequests[(index + 1) % openRequests.length];
            if (target) open(target.id);
          },
          close: () => setCurrentId(undefined),
          setStep,
          keep: () => {
            resolve('kept');
            toast.success(
              `${current?.volunteerName} continua na escala e recebe sua resposta agora.`,
            );
          },
          startCover: () => {
            if (!current) return;
            setPicked(undefined);
            setStep('covering');
            if (variant !== 'C') scrollTo('[data-testid="volunteer-pool"]');
          },
          onCoverPicked: (name) => {
            setPicked(name);
            setStep('confirm');
          },
          confirmCover: () => {
            if (!current) return;
            setCovered((previous) => ({
              ...previous,
              [current.assignmentId]: picked ?? null,
            }));
            resolve('covered');
            toast.success(
              picked
                ? `${current.volunteerName} saiu e ${picked} entrou. Os dois recebem aviso agora.`
                : `${current.volunteerName} saiu da escala e recebe aviso agora. A vaga ficou aberta.`,
            );
          },
          coverAssignmentId:
            step === 'covering' ? current?.assignmentId : undefined,
          isCovering: (assignmentId) =>
            step === 'covering' && current?.assignmentId === assignmentId,
          coveredAs: (assignmentId) => covered[assignmentId],
        };
  return (
    <ProtoContext.Provider value={value}>{children}</ProtoContext.Provider>
  );
}

// ─── Marker on the Assignment chip ───

function Tag({
  request,
  lookingBy,
  onClick,
}: {
  request: MockRequest;
  lookingBy?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Pedido de troca de ${request.volunteerName}, ${request.soon}`}
      onClick={onClick}
      className="radius-control inline-flex items-center gap-1 border border-meter-warning/60 bg-meter-warning/15 px-1.5 py-0.5 font-medium text-foreground text-xs leading-none hover:bg-meter-warning/25"
    >
      <ArrowLeftRight className="size-3" />
      Troca · {request.soon}
      {lookingBy ? (
        <span className="inline-flex items-center gap-0.5 text-muted-foreground">
          · <Eye className="size-3" />
          {lookingBy === ME ? 'você' : lookingBy}
        </span>
      ) : null}
    </button>
  );
}

export function ProtoMarker({ assignmentId }: { assignmentId: string }) {
  const ctx = useProtoBoard();
  const request = ctx?.openRequests.find(
    (candidate) => candidate.assignmentId === assignmentId,
  );
  if (!ctx || !request) return null;
  const tag = (
    <Tag
      request={request}
      lookingBy={ctx.lookingBy(request.id)}
      onClick={() => ctx.open(request.id)}
    />
  );
  if (ctx.variant !== 'C') return tag;
  const isOpen = ctx.current?.id === request.id;
  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => {
        // While the leader picks in the list, clicks there must not close the balloon.
        if (!next && ctx.step !== 'covering') ctx.close();
      }}
    >
      <PopoverTrigger
        render={<Tag request={request} lookingBy={ctx.lookingBy(request.id)} />}
        onClick={() => ctx.open(request.id)}
      />
      <PopoverContent
        side="bottom"
        align="start"
        className="w-[22rem] gap-3 p-4 text-sm"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-semibold text-base">{stepTitle(ctx)}</h2>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Fechar"
            onClick={ctx.close}
          >
            <X />
          </Button>
        </div>
        <Flow ctx={ctx} where="balloon" />
      </PopoverContent>
    </Popover>
  );
}

/** Outlines the Assignment being worked on, and shows the cover once confirmed. */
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
  const coveredAs = ctx?.coveredAs(assignmentId);
  if (coveredAs !== undefined)
    return (
      <span
        className={cn(
          'radius-control inline-flex items-center px-2 py-1 text-xs',
          coveredAs
            ? 'bg-secondary font-medium'
            : 'border border-dashed text-muted-foreground',
        )}
      >
        {coveredAs ?? 'Vaga aberta'}
      </span>
    );
  return (
    <span
      data-proto-swap={request ? assignmentId : undefined}
      className={cn(
        'relative inline-flex flex-wrap items-center gap-1',
        active && 'radius-control outline-2 outline-primary outline-offset-2',
      )}
    >
      {children}
    </span>
  );
}

// ─── Header count (decided in #1378) ───

export function ProtoHeaderCount() {
  const ctx = useProtoBoard();
  if (!ctx || ctx.openRequests.length === 0) return null;
  return (
    <Button variant="outline" size="sm" onClick={ctx.next}>
      <ArrowLeftRight />
      Pedidos de troca
      <span className="radius-control bg-meter-warning/20 px-1.5 font-semibold tabular-nums">
        {ctx.openRequests.length}
      </span>
      · Ver próximo
      <ChevronRight />
    </Button>
  );
}

// ─── The request ───

function Facts({ request, dense }: { request: MockRequest; dense?: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <div>
        <p className="font-semibold">{request.volunteerName}</p>
        <p className="text-muted-foreground">
          {request.roleLabel} · {request.eventTitle}
        </p>
        <p className="text-muted-foreground">
          {request.when} ·{' '}
          <span className="font-medium text-foreground">{request.soon}</span>
        </p>
      </div>
      {dense ? null : (
        <figure className="space-y-1">
          <blockquote className="radius-surface bg-muted px-3 py-2">
            “{request.reason}”
          </blockquote>
          <figcaption className="text-muted-foreground text-xs">
            Pedido {request.raisedAt}
          </figcaption>
        </figure>
      )}
      {request.previousKeptAt && !dense ? (
        <p className="flex items-start gap-1.5 text-muted-foreground text-xs">
          <Info className="mt-px size-3.5 shrink-0" />
          Você já manteve um pedido de {firstName(request.volunteerName)} para
          esta escala em {request.previousKeptAt}.
        </p>
      ) : null}
    </div>
  );
}

function LookingMark({ ctx, request }: { ctx: Ctx; request: MockRequest }) {
  const by = ctx.lookingBy(request.id);
  const mine = by === ME;
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3">
      <p className="text-muted-foreground text-xs">
        {by && !mine ? (
          <>
            <span className="font-medium text-foreground">{by}</span> está vendo
            este pedido.
          </>
        ) : mine ? (
          'Os outros líderes veem que você está cuidando disso.'
        ) : (
          `Avise os outros líderes que você está cuidando. ${firstName(request.volunteerName)} não vê.`
        )}
      </p>
      <Button
        variant={mine ? 'secondary' : 'ghost'}
        size="sm"
        onClick={ctx.toggleLooking}
        aria-pressed={mine}
      >
        <Eye />
        {mine ? 'Estou vendo' : 'Vou ver'}
      </Button>
    </div>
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

type Where = 'dialog' | 'rail' | 'balloon';

/** The flow's body for a step. Each variant only changes the container. */
function Flow({ ctx, where }: { ctx: Ctx; where: Where }) {
  const request = ctx.current;
  if (!request) return null;
  const first = firstName(request.volunteerName);
  const size = where === 'dialog' ? 'touch' : 'sm';
  const row = 'flex flex-wrap justify-end gap-2';
  if (ctx.step === 'request')
    return (
      <div className="space-y-4">
        <Facts request={request} />
        <div className={cn(row, where !== 'dialog' && 'justify-stretch')}>
          <Button
            variant="outline"
            size={size}
            className={cn(where !== 'dialog' && 'flex-1')}
            onClick={() => ctx.setStep('keep')}
          >
            <UserRoundCheck /> Manter {first}
          </Button>
          <Button
            size={size}
            className={cn(where !== 'dialog' && 'flex-1')}
            onClick={ctx.startCover}
          >
            <UserRoundMinus /> Trocar {first}
          </Button>
        </div>
        <LookingMark ctx={ctx} request={request} />
      </div>
    );
  if (ctx.step === 'keep')
    return (
      <div className="space-y-4">
        <Facts request={request} dense />
        <p className="text-sm">
          {first} continua escalado e recebe sua resposta agora.
        </p>
        <Message id="proto-keep" label={`Mensagem para ${first}`} />
        <div className={row}>
          <Button
            variant="outline"
            size={size}
            onClick={() => ctx.setStep('request')}
          >
            Voltar
          </Button>
          <Button size={size} onClick={ctx.keep}>
            Manter {first}
          </Button>
        </div>
      </div>
    );
  if (ctx.step === 'covering')
    return (
      <div className="space-y-3">
        <Facts request={request} dense />
        <p className="text-sm">
          {where === 'balloon'
            ? 'Escolha na lista ao lado quem entra no lugar, ou deixe a vaga aberta.'
            : `Escolha abaixo quem entra no lugar de ${first}. Os primeiros da lista são os mais indicados.`}
        </p>
        <div className={row}>
          <Button
            variant="ghost"
            size={size}
            onClick={() => ctx.setStep('request')}
          >
            Voltar
          </Button>
          <Button
            variant="outline"
            size={size}
            onClick={() => ctx.onCoverPicked(null)}
          >
            Só tirar, deixar a vaga aberta
          </Button>
        </div>
      </div>
    );
  return (
    <div className="space-y-4">
      <p className="text-sm">
        {ctx.picked ? (
          <>
            <span className="font-medium">{first}</span> sai e{' '}
            <span className="font-medium">{ctx.picked}</span> entra em{' '}
            {request.roleLabel}, {request.when}.
          </>
        ) : (
          <>
            <span className="font-medium">{first}</span> sai de{' '}
            {request.roleLabel}, {request.when}, e a vaga fica aberta.
          </>
        )}
      </p>
      <Message id="proto-cover-requester" label={`Mensagem para ${first}`} />
      {ctx.picked ? (
        <Message
          id="proto-cover-new"
          label={`Mensagem para ${firstName(ctx.picked)}`}
        />
      ) : null}
      <p className="text-muted-foreground text-xs">
        O aviso sai agora, sem esperar “Enviar atualizações”.
      </p>
      <div className={row}>
        <Button
          variant="outline"
          size={size}
          onClick={() => ctx.setStep('covering')}
        >
          Escolher outra pessoa
        </Button>
        <Button size={size} onClick={ctx.confirmCover}>
          Confirmar troca
        </Button>
      </div>
    </div>
  );
}

function stepTitle(ctx: Ctx) {
  const first = firstName(ctx.current?.volunteerName ?? '');
  return {
    request: `${first} pediu troca`,
    keep: `Manter ${first} na escala`,
    covering: `Quem entra no lugar de ${first}?`,
    confirm: 'Confirmar troca',
  }[ctx.step];
}

/** A: the request and the final confirm are dialogs; picking happens in the rail. */
export function ProtoPanel() {
  const ctx = useProtoBoard();
  if (!ctx?.current || ctx.variant !== 'A' || ctx.step === 'covering')
    return null;
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(open) => !open && ctx.close()}
      title={stepTitle(ctx)}
    >
      <Flow ctx={ctx} where="dialog" />
    </ResponsiveFormSurface>
  );
}

/**
 * Top of the volunteer list. A shows it only while picking; B runs the whole
 * flow here; C leaves the rail as it is (the balloon points at it).
 */
export function ProtoRailSlot() {
  const ctx = useProtoBoard();
  if (!ctx?.current) return null;
  const showsHere =
    ctx.variant === 'B' || (ctx.variant === 'A' && ctx.step === 'covering');
  if (!showsHere) return null;
  return (
    <section
      aria-label={stepTitle(ctx)}
      className="radius-surface space-y-3 border border-primary/40 bg-primary/5 p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold text-sm">{stepTitle(ctx)}</h2>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Fechar"
          onClick={ctx.close}
        >
          <X />
        </Button>
      </div>
      <Flow ctx={ctx} where="rail" />
    </section>
  );
}
