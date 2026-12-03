// PROTOTYPE (#1378 Swap request screens): throwaway, lives only on prototype/1378-swap-request-screens.
// Three variants of the volunteer's ask + status on the shift screen, driven by ?variant= and ?state=.
// Nothing is sent: every action only changes ?state=.
import {
  ArrowLeftRight,
  type Check,
  CheckCircle2,
  Circle,
  Eye,
  MessageSquare,
  TriangleAlert,
} from 'lucide-react';
import { useState } from 'react';
import type { CachedAssignmentDetail } from '../lib/my-schedule-schemas.types';
import type { PrototypeOption } from '@/components/prototype-switcher';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export const VOLUNTEER_VARIANTS: PrototypeOption[] = [
  { key: '0', name: 'Hoje (develop)' },
  { key: 'A', name: 'Folha em dois passos' },
  { key: 'B', name: 'Tudo na página' },
  { key: 'C', name: 'Aviso primeiro, resumo no topo' },
];

export const VOLUNTEER_STATES: PrototypeOption[] = [
  { key: 'none', name: 'Sem pedido' },
  { key: 'sent', name: 'Enviado' },
  { key: 'seen', name: 'Líder viu' },
  { key: 'covered', name: 'Coberto (tirado)' },
  { key: 'kept', name: 'Mantido' },
  { key: 'kept-again', name: 'Mantido + novo pedido' },
];

const WARNING =
  'Isso avisa seu líder. Você continua escalado até ele mudar a escala.';
const MIN = 10;
const MOCK = {
  reason: 'Vou viajar com a família nesse fim de semana e só volto na segunda.',
  sentAt: 'seg, 1 dez · 14:02',
  seenAt: 'seg, 1 dez · 18:40',
  resolvedAt: 'ter, 2 dez · 09:10',
  keptMessage:
    'Preciso muito de você nesse dia. Se não der mesmo, me chama no WhatsApp.',
  coveredMessage: 'Tranquilo, já resolvi. Boa viagem!',
};

type State = 'none' | 'sent' | 'seen' | 'covered' | 'kept' | 'kept-again';

interface VariantProps {
  detail: CachedAssignmentDetail;
  state: State;
  setState: (state: State) => void;
  isOnline: boolean;
}

const leaderOf = (detail: CachedAssignmentDetail) =>
  detail.leaderName ?? 'Seu líder';
const isOpen = (state: State) =>
  state === 'sent' || state === 'seen' || state === 'kept-again';
const canAsk = (state: State) => state === 'none' || state === 'kept';

function title(state: State, leader: string) {
  return {
    none: '',
    sent: 'Pedido de troca enviado',
    'kept-again': 'Pedido de troca enviado',
    seen: `${leader} viu seu pedido`,
    covered: 'Você foi tirado desta escala',
    kept: `${leader} manteve você na escala`,
  }[state];
}

const tone: Record<State, string> = {
  none: '',
  sent: 'border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100',
  'kept-again':
    'border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100',
  seen: 'border-sky-500/40 bg-sky-500/10 text-sky-950 dark:text-sky-100',
  covered:
    'border-green-600/30 bg-green-600/8 text-green-900 dark:text-green-100',
  kept: 'surface-subtle',
};

function ReasonField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const short = value.trim().length < MIN;
  return (
    <div className="space-y-2">
      <Label htmlFor="proto-swap-reason">Por que você não pode servir?</Label>
      <Textarea
        id="proto-swap-reason"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Ex.: vou viajar nesse fim de semana"
      />
      <p className="text-muted-foreground text-sm">
        {short
          ? `Escreva pelo menos ${MIN} caracteres. Só os líderes do ministério veem.`
          : 'Só os líderes do ministério veem.'}
      </p>
    </div>
  );
}

function Quote({ children }: { children: React.ReactNode }) {
  return (
    <blockquote className="border-current/30 border-l-2 pl-3 text-sm italic opacity-90">
      {children}
    </blockquote>
  );
}

function WithdrawButton({ onWithdraw }: { onWithdraw: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="touch" onClick={() => setOpen(true)}>
        Desistir do pedido
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Desistir do pedido de troca?</AlertDialogTitle>
            <AlertDialogDescription>
              O líder deixa de ver o pedido. Você segue escalado normalmente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Manter pedido</AlertDialogCancel>
            <AlertDialogAction onClick={onWithdraw}>Desistir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** The ask row below the header (same placement as develop). */
function AskRow({
  onAsk,
  disabled,
  hint = 'Não vai conseguir servir neste dia?',
}: {
  onAsk: () => void;
  disabled: boolean;
  hint?: string;
}) {
  return (
    <section className="surface-subtle flex items-center justify-between gap-4 px-4 py-3">
      <p className="text-muted-foreground text-sm">{hint}</p>
      <Button disabled={disabled} onClick={onAsk}>
        <ArrowLeftRight aria-hidden="true" />
        Pedir troca
      </Button>
    </section>
  );
}

// ─── Variant A: sheet with two steps, status banner with 3-dot progress ───

function Progress({ state }: { state: State }) {
  const resolved = state === 'covered' || state === 'kept';
  const steps = [
    { label: 'Enviado', done: true },
    { label: 'Líder viu', done: state === 'seen' || resolved },
    {
      label:
        state === 'covered'
          ? 'Tirado'
          : state === 'kept'
            ? 'Mantido'
            : 'Decisão',
      done: resolved,
    },
  ];
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
      {steps.map((step, index) => (
        <li key={step.label} className="flex items-center gap-1.5">
          {step.done ? (
            <CheckCircle2 className="size-4" aria-hidden="true" />
          ) : (
            <Circle className="size-4 opacity-50" aria-hidden="true" />
          )}
          <span className={cn(!step.done && 'opacity-60')}>{step.label}</span>
          {index < steps.length - 1 ? (
            <span aria-hidden="true" className="opacity-40">
              —
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function VariantA({ detail, state, setState, isOnline }: VariantProps) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'reason' | 'confirm'>('reason');
  const [reason, setReason] = useState('');
  const leader = leaderOf(detail);
  const close = (next: boolean) => {
    setOpen(next);
    if (!next) setStep('reason');
  };
  return (
    <>
      {state !== 'none' ? (
        <section
          className={cn('radius-surface flex gap-3 border p-4', tone[state])}
        >
          <ArrowLeftRight aria-hidden="true" className="mt-0.5 size-5" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-semibold">{title(state, leader)}</p>
            <Progress state={state === 'kept-again' ? 'sent' : state} />
            {isOpen(state) ? (
              <p className="text-sm">
                Você continua escalado até {leader} mudar a escala.
              </p>
            ) : null}
            {state === 'kept-again' ? (
              <p className="text-sm opacity-80">
                Seu pedido anterior foi mantido em {MOCK.resolvedAt}.
              </p>
            ) : null}
            {isOpen(state) ? <Quote>{MOCK.reason}</Quote> : null}
            {state === 'covered' || state === 'kept' ? (
              <p className="flex gap-2 text-sm">
                <MessageSquare className="mt-0.5 size-4 shrink-0" />
                <span>
                  {leader}: “
                  {state === 'covered' ? MOCK.coveredMessage : MOCK.keptMessage}
                  ”
                </span>
              </p>
            ) : null}
            {isOpen(state) ? (
              <div className="pt-1">
                <WithdrawButton onWithdraw={() => setState('none')} />
              </div>
            ) : null}
          </div>
        </section>
      ) : null}
      {canAsk(state) ? (
        <AskRow
          disabled={!isOnline}
          onAsk={() => setOpen(true)}
          hint={
            state === 'kept'
              ? 'Ainda não vai dar? Você pode pedir de novo.'
              : undefined
          }
        />
      ) : null}
      <ResponsiveFormSurface
        open={open}
        onOpenChange={close}
        title={step === 'reason' ? 'Pedir troca' : 'Enviar o pedido?'}
        description={
          step === 'reason'
            ? `${detail.eventTitle} · ${detail.roleName}`
            : undefined
        }
        footer={
          step === 'reason' ? (
            <>
              <Button
                variant="outline"
                size="touch"
                onClick={() => close(false)}
              >
                Cancelar
              </Button>
              <Button
                size="touch"
                disabled={reason.trim().length < MIN}
                onClick={() => setStep('confirm')}
              >
                Continuar
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="touch"
                onClick={() => setStep('reason')}
              >
                Voltar
              </Button>
              <Button
                size="touch"
                onClick={() => {
                  close(false);
                  setState(state === 'kept' ? 'kept-again' : 'sent');
                }}
              >
                Enviar pedido
              </Button>
            </>
          )
        }
      >
        {step === 'reason' ? (
          <ReasonField value={reason} onChange={setReason} />
        ) : (
          <div className="space-y-4">
            <Alert>
              <TriangleAlert />
              <AlertTitle>{WARNING}</AlertTitle>
            </Alert>
            <div className="space-y-1">
              <p className="text-muted-foreground text-xs">Seu motivo</p>
              <Quote>{reason}</Quote>
            </div>
          </div>
        )}
      </ResponsiveFormSurface>
    </>
  );
}

// ─── Variant B: no dialog; inline form + a dated timeline card ───

function Timeline({ state, leader }: { state: State; leader: string }) {
  const entries: {
    icon: typeof Check;
    text: string;
    at: string;
    quote?: string;
  }[] = [];
  if (state === 'kept-again') {
    entries.push(
      {
        icon: ArrowLeftRight,
        text: 'Você pediu troca',
        at: 'sex, 28 nov · 10:15',
      },
      {
        icon: MessageSquare,
        text: `${leader} manteve você na escala`,
        at: MOCK.resolvedAt,
        quote: MOCK.keptMessage,
      },
    );
  }
  entries.push({
    icon: ArrowLeftRight,
    text:
      state === 'kept-again' ? 'Você pediu troca de novo' : 'Você pediu troca',
    at: MOCK.sentAt,
    quote: MOCK.reason,
  });
  if (state === 'seen' || state === 'covered' || state === 'kept')
    entries.push({
      icon: Eye,
      text: `${leader} viu seu pedido`,
      at: MOCK.seenAt,
    });
  if (state === 'covered')
    entries.push({
      icon: CheckCircle2,
      text: `${leader} tirou você desta escala`,
      at: MOCK.resolvedAt,
      quote: MOCK.coveredMessage,
    });
  if (state === 'kept')
    entries.push({
      icon: MessageSquare,
      text: `${leader} manteve você na escala`,
      at: MOCK.resolvedAt,
      quote: MOCK.keptMessage,
    });
  return (
    <ol className="space-y-3">
      {entries.map(({ icon: Icon, text, at, quote }) => (
        <li key={text + at} className="grid grid-cols-[1.25rem_1fr] gap-x-3">
          <Icon className="mt-0.5 size-4 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm">
              <span className="font-medium">{text}</span>
              <span className="text-muted-foreground"> · {at}</span>
            </p>
            {quote ? <Quote>{quote}</Quote> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

function VariantB({ detail, state, setState, isOnline }: VariantProps) {
  const [mode, setMode] = useState<'idle' | 'reason' | 'confirm'>('idle');
  const [reason, setReason] = useState('');
  const leader = leaderOf(detail);
  return (
    <>
      {state !== 'none' ? (
        <Card className="surface-panel">
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="workspace-section-title">Seu pedido de troca</h2>
            <span
              className={cn(
                'radius-control border px-2 py-0.5 font-medium text-xs',
                tone[state],
              )}
            >
              {isOpen(state)
                ? state === 'seen'
                  ? 'Líder viu'
                  : 'Aguardando o líder'
                : state === 'covered'
                  ? 'Você saiu da escala'
                  : 'Você continua na escala'}
            </span>
          </CardHeader>
          <CardContent className="space-y-4">
            <Timeline state={state} leader={leader} />
            {isOpen(state) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <p className="text-muted-foreground text-sm">
                  Você continua escalado até {leader} mudar a escala.
                </p>
                <WithdrawButton onWithdraw={() => setState('none')} />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      {canAsk(state) && mode === 'idle' ? (
        <AskRow
          disabled={!isOnline}
          onAsk={() => setMode('reason')}
          hint={
            state === 'kept'
              ? 'Ainda não vai dar? Você pode pedir de novo.'
              : undefined
          }
        />
      ) : null}
      {mode !== 'idle' ? (
        <Card className="surface-panel border-primary/40">
          <CardHeader>
            <h2 className="workspace-section-title">Pedir troca</h2>
          </CardHeader>
          <CardContent className="space-y-4">
            {mode === 'reason' ? (
              <ReasonField value={reason} onChange={setReason} />
            ) : (
              <>
                <Quote>{reason}</Quote>
                <Alert className="border-amber-500/50 bg-amber-500/10">
                  <TriangleAlert />
                  <AlertTitle>{WARNING}</AlertTitle>
                </Alert>
              </>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                size="touch"
                onClick={() => setMode(mode === 'confirm' ? 'reason' : 'idle')}
              >
                {mode === 'confirm' ? 'Voltar' : 'Cancelar'}
              </Button>
              {mode === 'reason' ? (
                <Button
                  size="touch"
                  disabled={reason.trim().length < MIN}
                  onClick={() => setMode('confirm')}
                >
                  Revisar pedido
                </Button>
              ) : (
                <Button
                  size="touch"
                  onClick={() => {
                    setMode('idle');
                    setState(state === 'kept' ? 'kept-again' : 'sent');
                  }}
                >
                  Enviar pedido
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}

// ─── Variant C: warning first, then reason; status as a header chip + one line ───

export function VariantCHeaderChip({ state }: { state: State }) {
  if (state === 'none') return null;
  const label = {
    sent: 'Aguardando o líder',
    'kept-again': 'Aguardando o líder',
    seen: 'Líder viu',
    covered: 'Você saiu da escala',
    kept: 'Mantido na escala',
  }[state];
  return (
    <div
      className={cn(
        'radius-surface flex items-center gap-2 border px-3 py-1.5 text-sm',
        tone[state],
      )}
    >
      <span className="text-xs opacity-75">Troca</span>
      <span className="font-medium text-xs">{label}</span>
    </div>
  );
}

function VariantC({ detail, state, setState, isOnline }: VariantProps) {
  const [warnOpen, setWarnOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const leader = leaderOf(detail);
  const line = {
    none: '',
    sent: `Você pediu troca em ${MOCK.sentAt}.`,
    'kept-again': `Você pediu troca de novo em ${MOCK.sentAt}. O anterior foi mantido.`,
    seen: `${leader} viu seu pedido em ${MOCK.seenAt}. Você continua escalado até ele mudar a escala.`,
    covered: `${leader} tirou você desta escala em ${MOCK.resolvedAt}.`,
    kept: `${leader} manteve você na escala em ${MOCK.resolvedAt}.`,
  }[state];
  return (
    <>
      {state !== 'none' ? (
        <section className="surface-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="text-sm">{line}</p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDetailsOpen(true)}
            >
              Ver pedido
            </Button>
            {canAsk(state) ? (
              <Button
                size="sm"
                disabled={!isOnline}
                onClick={() => setWarnOpen(true)}
              >
                Pedir de novo
              </Button>
            ) : null}
          </div>
        </section>
      ) : (
        <AskRow disabled={!isOnline} onAsk={() => setWarnOpen(true)} />
      )}
      <AlertDialog open={warnOpen} onOpenChange={setWarnOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Pedir para sair desta escala?</AlertDialogTitle>
            <AlertDialogDescription>{WARNING}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Agora não</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setWarnOpen(false);
                setFormOpen(true);
              }}
            >
              Entendi, continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ResponsiveFormSurface
        open={formOpen}
        onOpenChange={setFormOpen}
        title="Pedir troca"
        description={`Você continua escalado até ${leader} mudar a escala.`}
        footer={
          <>
            <Button
              variant="outline"
              size="touch"
              onClick={() => setFormOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="touch"
              disabled={reason.trim().length < MIN}
              onClick={() => {
                setFormOpen(false);
                setState(state === 'kept' ? 'kept-again' : 'sent');
              }}
            >
              Enviar pedido
            </Button>
          </>
        }
      >
        <ReasonField value={reason} onChange={setReason} />
      </ResponsiveFormSurface>
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {title(state, leader) || 'Pedido de troca'}
            </DialogTitle>
            <DialogDescription>
              {detail.eventTitle} · {detail.roleName}
            </DialogDescription>
          </DialogHeader>
          <Timeline state={state} leader={leader} />
          {isOpen(state) ? (
            <div className="flex justify-end">
              <WithdrawButton
                onWithdraw={() => {
                  setDetailsOpen(false);
                  setState('none');
                }}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

export function VolunteerSwapPrototype({
  variant,
  ...props
}: VariantProps & { variant: string }) {
  if (variant === 'A') return <VariantA {...props} />;
  if (variant === 'B') return <VariantB {...props} />;
  return <VariantC {...props} />;
}

export type VolunteerProtoState = State;
