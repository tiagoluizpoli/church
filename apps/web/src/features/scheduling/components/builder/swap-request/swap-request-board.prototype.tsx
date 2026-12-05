// PROTOTYPE (#1402 Leader's Swap request panel): throwaway, lives only on prototype/1402-leader-swap-panel.
// Builds on #1378 (the "Troca · em N dias" tag + "Ver próximo" button).
// Owner picked variant C (a balloon on the Assignment), then after the critique:
// - Trocar shrinks the balloon to a strip on the chip; the volunteer list leads the pick.
// - On a phone the whole flow runs in the bottom sheet, candidates included.
// - "Confirmar troca" gives a 10 s "Desfazer" before the notice goes out.
// The requests are fake, laid on the board's first upcoming Assignments; nothing is saved.

import { compareInstants, now, parseInstant } from '@church/time';
import {
  ArrowLeftRight,
  Check,
  ChevronRight,
  Eye,
  Info,
  UserRoundCheck,
  UserRoundMinus,
  X,
} from 'lucide-react';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import {
  type PrototypeOption,
  PrototypeSwitcher,
} from '@/components/prototype-switcher';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import type { CycleBuilderData } from '@/features/scheduling/hooks/use-cycle-builder.types';
import { startsIn } from '@/features/volunteers/lib/assignment-day-label';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { formatInstantRangeOf } from '@/shared/utils/church-time';

export const LEADER_VARIANTS: PrototypeOption[] = [
  { key: '0', name: 'Hoje (develop)' },
  { key: 'C', name: 'Balão na escala (escolhida)' },
];

const ME = 'Natália';
const UNDO_SECONDS = 10;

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

interface Looking {
  by: string;
  since: string;
}

/** A ranked candidate for the spot, handed over by the board for the phone sheet. */
export interface ProtoCandidate {
  id: string;
  name: string;
  ideal: boolean;
  needsReason: boolean;
}

interface Ctx {
  openRequests: MockRequest[];
  current?: MockRequest;
  step: Step;
  /** undefined = nobody picked yet, null = leave the spot open. */
  picked?: string | null;
  drafts: Record<string, string>;
  setDraft: (key: string, value: string) => void;
  looking: (id: string) => Looking | undefined;
  toggleLooking: () => void;
  open: (id: string) => void;
  next: () => void;
  close: () => void;
  setStep: (step: Step) => void;
  keep: () => void;
  startCover: () => void;
  onCoverPicked: (name: string | null) => void;
  confirmCover: () => void;
  /** The Assignment whose spot the volunteer list is choosing for. */
  coverAssignmentId?: string;
  isCovering: (assignmentId: string) => boolean;
  /** After a confirmed cover: the new name, or null for an open spot. */
  coveredAs: (assignmentId: string) => string | null | undefined;
  candidates: ProtoCandidate[];
  setCandidates: (candidates: ProtoCandidate[]) => void;
}

const ProtoContext = createContext<Ctx | null>(null);
export const useProtoBoard = () => useContext(ProtoContext);

const firstName = (name: string) => name.split(' ')[0];
const isDesktopQuery = '(min-width: 768px)';

function focusSoon(selector: string) {
  window.setTimeout(() => {
    const element = document.querySelector<HTMLElement>(selector);
    element?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    element?.focus({ preventScroll: true });
  }, 60);
}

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
  const isDesktop = useMediaQuery(isDesktopQuery);
  const [status, setStatus] = useState<Record<string, Status>>({});
  // proto-2 starts marked by another leader, so the shared mark can be seen.
  const [looking, setLooking] = useState<Record<string, Looking | undefined>>({
    'proto-2': { by: 'Carlos', since: 'hoje às 09:12' },
  });
  const [covered, setCovered] = useState<Record<string, string | null>>({});
  const [currentId, setCurrentId] = useState<string>();
  const [step, setStepState] = useState<Step>('request');
  const [picked, setPicked] = useState<string | null>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [candidates, setCandidates] = useState<ProtoCandidate[]>([]);
  const openRequests = requests.filter(
    ({ id }) => (status[id] ?? 'open') === 'open',
  );
  const current = requests.find(({ id }) => id === currentId);
  const setStep = (next: Step) => {
    setStepState(next);
    if (next === 'covering' && isDesktop) {
      // The list leads: bring it to its top and put focus on the best pick.
      document
        .querySelector(
          '[data-testid="volunteer-pool"] [data-slot="scroll-area-viewport"]',
        )
        ?.scrollTo({ top: 0 });
      focusSoon('[data-testid="volunteer-pick-me"]');
    }
    if (next !== 'covering') focusSoon('[data-proto-step-title]');
  };
  const open = (id: string) => {
    const request = requests.find((candidate) => candidate.id === id);
    if (!request) return;
    setCurrentId(id);
    setPicked(undefined);
    setDrafts({});
    setStepState('request');
    document
      .querySelector(`[data-proto-swap="${request.assignmentId}"]`)
      ?.scrollIntoView({ block: 'center', inline: 'nearest' });
  };
  const resolve = (next: Status) => {
    if (!current) return;
    setStatus((previous) => ({ ...previous, [current.id]: next }));
    setCurrentId(undefined);
  };
  const reopen = (request: MockRequest) => {
    setStatus((previous) => ({ ...previous, [request.id]: 'open' }));
    setCovered((previous) => {
      const { [request.assignmentId]: _removed, ...rest } = previous;
      return rest;
    });
  };
  const value: Ctx | null =
    variant === '0'
      ? null
      : {
          openRequests,
          current,
          step,
          picked,
          drafts,
          setDraft: (key, text) =>
            setDrafts((previous) => ({ ...previous, [key]: text })),
          looking: (id) => looking[id],
          toggleLooking: () => {
            if (!current) return;
            setLooking((previous) => ({
              ...previous,
              [current.id]:
                previous[current.id]?.by === ME
                  ? undefined
                  : { by: ME, since: 'agora' },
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
            if (!current) return;
            const request = current;
            resolve('kept');
            toast.success(
              `${firstName(request.volunteerName)} continua na escala.`,
              {
                description: `A resposta sai em ${UNDO_SECONDS} s.`,
                duration: UNDO_SECONDS * 1000,
                action: { label: 'Desfazer', onClick: () => reopen(request) },
              },
            );
          },
          startCover: () => setStep('covering'),
          onCoverPicked: (name) => {
            setPicked(name);
            setStep('confirm');
          },
          confirmCover: () => {
            if (!current) return;
            const request = current;
            setCovered((previous) => ({
              ...previous,
              [request.assignmentId]: picked ?? null,
            }));
            resolve('covered');
            const first = firstName(request.volunteerName);
            toast.success(
              picked
                ? `${first} saiu e ${firstName(picked)} entrou.`
                : `${first} saiu. A vaga ficou aberta.`,
              {
                description: picked
                  ? `Os dois recebem aviso em ${UNDO_SECONDS} s.`
                  : `${first} recebe aviso em ${UNDO_SECONDS} s.`,
                duration: UNDO_SECONDS * 1000,
                action: { label: 'Desfazer', onClick: () => reopen(request) },
              },
            );
          },
          coverAssignmentId:
            step === 'covering' ? current?.assignmentId : undefined,
          isCovering: (assignmentId) =>
            step === 'covering' && current?.assignmentId === assignmentId,
          coveredAs: (assignmentId) => covered[assignmentId],
          candidates,
          setCandidates,
        };
  return (
    <ProtoContext.Provider value={value}>{children}</ProtoContext.Provider>
  );
}

// ─── Tag on the Assignment chip ───

interface TagProps extends ComponentProps<'button'> {
  request: MockRequest;
  looking?: Looking;
}

/** Forwards every prop, so the balloon's trigger wiring (aria, ref, focus return) lands on it. */
function Tag({ request, looking, className, ...props }: TagProps) {
  const who = looking ? (looking.by === ME ? 'você' : looking.by) : undefined;
  return (
    <button
      type="button"
      aria-label={`Pedido de troca de ${request.volunteerName}, ${request.soon}${who ? `, ${who === 'você' ? 'você está vendo' : `${who} está vendo`}` : ''}`}
      {...props}
      className={cn(
        'radius-control inline-flex shrink-0 items-center gap-1 whitespace-nowrap border border-meter-warning/60 bg-meter-warning/15 px-1.5 py-0.5 font-medium text-foreground text-xs leading-none hover:bg-meter-warning/25 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2',
        className,
      )}
    >
      <ArrowLeftRight className="size-3" aria-hidden />
      Troca · {request.soon}
      {who ? (
        <span className="inline-flex items-center gap-0.5 text-muted-foreground">
          <Eye className="ml-0.5 size-3" aria-hidden />
          {who}
        </span>
      ) : null}
    </button>
  );
}

export function ProtoMarker({ assignmentId }: { assignmentId: string }) {
  const ctx = useProtoBoard();
  const isDesktop = useMediaQuery(isDesktopQuery);
  const request = ctx?.openRequests.find(
    (candidate) => candidate.assignmentId === assignmentId,
  );
  if (!ctx || !request) return null;
  const looking = ctx.looking(request.id);
  // A phone gets the bottom sheet (ProtoPanel); the tag only opens it.
  if (!isDesktop)
    return (
      <Tag
        request={request}
        looking={looking}
        onClick={() => ctx.open(request.id)}
      />
    );
  const isOpen = ctx.current?.id === request.id;
  const covering = isOpen && ctx.step === 'covering';
  return (
    <Popover
      open={isOpen}
      // Covering hands focus to the list, so the balloon must not trap it there.
      modal={covering ? false : 'trap-focus'}
      onOpenChange={(next, details) => {
        if (next) return;
        if (!covering) return ctx.close();
        // While picking, Esc steps back to the request; clicks in the list stay.
        if (details.reason === 'escape-key') ctx.setStep('request');
      }}
    >
      <PopoverTrigger
        render={<Tag request={request} looking={looking} />}
        onClick={() => ctx.open(request.id)}
      />
      <PopoverContent
        side="bottom"
        align="start"
        initialFocus={covering ? false : undefined}
        className={cn(
          'gap-3 text-sm',
          covering ? 'w-auto p-2' : 'w-[22rem] p-4',
        )}
      >
        {covering ? (
          <CoveringStrip ctx={ctx} request={request} />
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <PopoverTitle
                data-proto-step-title
                tabIndex={-1}
                className="font-semibold text-base outline-none"
              >
                {stepTitle(ctx)}
              </PopoverTitle>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Fechar"
                onClick={ctx.close}
              >
                <X />
              </Button>
            </div>
            <Flow ctx={ctx} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** While the list leads, the balloon is only a reminder pinned to the chip. */
function CoveringStrip({ ctx, request }: { ctx: Ctx; request: MockRequest }) {
  return (
    <div className="flex items-center gap-2">
      <PopoverTitle className="px-1 font-medium text-sm">
        Escolha na lista quem entra no lugar de{' '}
        {firstName(request.volunteerName)}
      </PopoverTitle>
      <Button variant="ghost" size="sm" onClick={() => ctx.setStep('request')}>
        Voltar
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => ctx.onCoverPicked(null)}
      >
        <UserRoundMinus /> Só tirar
      </Button>
    </div>
  );
}

/** Keeps the chip looking like a chip, outlines the one being worked on, marks a fresh cover. */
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
  if (coveredAs === null)
    return (
      <span className="radius-control inline-flex items-center border border-dashed px-2 py-1 text-muted-foreground text-xs">
        Vaga aberta
      </span>
    );
  return (
    <span
      data-proto-swap={request ? assignmentId : undefined}
      className={cn(
        'relative inline-flex items-center gap-1',
        active && 'radius-control outline-2 outline-primary outline-offset-2',
      )}
    >
      {children}
      {coveredAs ? (
        <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-muted-foreground text-xs">
          <Check className="size-3" aria-hidden /> trocado agora
        </span>
      ) : null}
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

function Facts({ request }: { request: MockRequest }) {
  return (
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
  );
}

function Reason({ request }: { request: MockRequest }) {
  return (
    <figure className="space-y-1">
      <blockquote className="radius-surface bg-muted px-3 py-2">
        “{request.reason}”
      </blockquote>
      <figcaption className="text-muted-foreground text-xs">
        Pedido {request.raisedAt}
      </figcaption>
    </figure>
  );
}

function LookingMark({ ctx, request }: { ctx: Ctx; request: MockRequest }) {
  const looking = ctx.looking(request.id);
  const mine = looking?.by === ME;
  const someoneElse = looking && !mine;
  return (
    <div className="flex items-center justify-between gap-3 border-t pt-3">
      <p className="text-muted-foreground text-xs">
        {someoneElse ? (
          <>
            <span className="font-medium text-foreground">{looking.by}</span>{' '}
            está vendo desde {looking.since}.
          </>
        ) : mine ? (
          'Os outros líderes veem que você está cuidando disso.'
        ) : (
          `Avise os outros líderes que você está cuidando. ${firstName(request.volunteerName)} não vê.`
        )}
      </p>
      <Button
        variant={mine ? 'secondary' : 'ghost'}
        onClick={ctx.toggleLooking}
        aria-pressed={mine}
      >
        <Eye />
        {mine ? 'Estou vendo' : someoneElse ? 'Assumir' : 'Vou ver'}
      </Button>
    </div>
  );
}

function Message({
  ctx,
  draftKey,
  label,
}: {
  ctx: Ctx;
  draftKey: string;
  label: string;
}) {
  const id = `proto-${draftKey}`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        rows={2}
        placeholder="Opcional"
        value={ctx.drafts[draftKey] ?? ''}
        onChange={(event) => ctx.setDraft(draftKey, event.target.value)}
      />
    </div>
  );
}

/** The step's body. Buttons take their size from the surface (32px desktop, 44px in the sheet). */
function Flow({ ctx }: { ctx: Ctx }) {
  const request = ctx.current;
  if (!request) return null;
  const first = firstName(request.volunteerName);
  const row = 'flex flex-wrap justify-end gap-2';
  if (ctx.step === 'request')
    return (
      <div className="space-y-4">
        <Facts request={request} />
        <Reason request={request} />
        {request.previousKeptAt ? (
          <p className="flex items-start gap-1.5 text-muted-foreground text-xs">
            <Info className="mt-px size-3.5 shrink-0" aria-hidden />
            Você já manteve um pedido de {first} para esta escala em{' '}
            {request.previousKeptAt}.
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => ctx.setStep('keep')}>
            <UserRoundCheck /> Manter {first}
          </Button>
          <Button onClick={ctx.startCover}>
            <ArrowLeftRight /> Trocar {first}
          </Button>
        </div>
        <LookingMark ctx={ctx} request={request} />
      </div>
    );
  if (ctx.step === 'keep')
    return (
      <div className="space-y-4">
        <Facts request={request} />
        <p>{first} continua na escala e recebe sua resposta.</p>
        <Message ctx={ctx} draftKey="keep" label={`Mensagem para ${first}`} />
        <div className={row}>
          <Button variant="outline" onClick={() => ctx.setStep('request')}>
            Voltar
          </Button>
          <Button onClick={ctx.keep}>Manter {first}</Button>
        </div>
      </div>
    );
  if (ctx.step === 'covering') return <SheetCandidates ctx={ctx} />;
  return (
    <div className="space-y-4">
      <p>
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
      <p className="line-clamp-1 text-muted-foreground text-xs">
        Motivo: “{request.reason}”
      </p>
      <Message
        ctx={ctx}
        draftKey="requester"
        label={`Mensagem para ${first}`}
      />
      {ctx.picked ? (
        <Message
          ctx={ctx}
          draftKey={`new-${ctx.picked}`}
          label={`Mensagem para ${firstName(ctx.picked)}`}
        />
      ) : null}
      <p className="text-muted-foreground text-xs">
        {ctx.picked
          ? `${first} e ${firstName(ctx.picked)} recebem`
          : `${first} recebe`}{' '}
        aviso logo depois, sem esperar “Enviar atualizações”. Dá para desfazer
        por {UNDO_SECONDS} s.
      </p>
      <div className={row}>
        <Button variant="outline" onClick={() => ctx.setStep('covering')}>
          {ctx.picked ? 'Escolher outra pessoa' : 'Voltar'}
        </Button>
        <Button onClick={ctx.confirmCover}>Confirmar troca</Button>
      </div>
    </div>
  );
}

/** Phone only: the ranked candidates inside the sheet, so the pick never leaves it. */
function SheetCandidates({ ctx }: { ctx: Ctx }) {
  const request = ctx.current;
  if (!request) return null;
  return (
    <div className="space-y-3">
      <p className="text-muted-foreground">
        {request.roleLabel} · {request.when}. Os mais indicados vêm primeiro.
      </p>
      <ul className="divide-y rounded-[inherit]">
        {ctx.candidates.map((candidate) => (
          <li key={candidate.id} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">
                {candidate.name}
              </span>
              {candidate.needsReason ? (
                <span className="text-muted-foreground text-xs">
                  Disse que não pode · pede um motivo
                </span>
              ) : null}
            </span>
            {candidate.ideal ? <Badge variant="secondary">Ideal</Badge> : null}
            <Button
              variant={candidate.ideal ? 'default' : 'outline'}
              onClick={() => ctx.onCoverPicked(candidate.name)}
            >
              Escolher
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={() => ctx.setStep('request')}>
          Voltar
        </Button>
        <Button variant="outline" onClick={() => ctx.onCoverPicked(null)}>
          <UserRoundMinus /> Só tirar, deixar a vaga aberta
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

/** Phone: the whole flow in the bottom sheet. Desktop uses the balloon. */
export function ProtoPanel() {
  const ctx = useProtoBoard();
  const isDesktop = useMediaQuery(isDesktopQuery);
  if (!ctx?.current || isDesktop) return null;
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(open) => !open && ctx.close()}
      title={stepTitle(ctx)}
    >
      <div className="text-sm">
        <Flow ctx={ctx} />
      </div>
    </ResponsiveFormSurface>
  );
}

/** Desktop, while covering: the list's own heading says whose spot it is choosing for. */
export function ProtoRailSlot() {
  const ctx = useProtoBoard();
  const isDesktop = useMediaQuery(isDesktopQuery);
  const ref = useRef<HTMLElement>(null);
  const showing = Boolean(ctx?.current && ctx.step === 'covering' && isDesktop);
  useEffect(() => {
    if (showing) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [showing]);
  if (!ctx?.current || !showing) return null;
  const request = ctx.current;
  return (
    <section
      ref={ref}
      aria-label={stepTitle(ctx)}
      className="radius-surface space-y-1 border border-primary/40 bg-primary/5 p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold text-sm">{stepTitle(ctx)}</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => ctx.setStep('request')}
        >
          Voltar ao pedido
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        {request.roleLabel} · {request.eventTitle} · {request.when}
      </p>
    </section>
  );
}

/** The switcher bar steps aside while a request is open, so it never covers the sheet's buttons. */
export function ProtoSwitcherWhenIdle() {
  const ctx = useProtoBoard();
  if (ctx?.current) return null;
  return <PrototypeSwitcher variants={LEADER_VARIANTS} />;
}
