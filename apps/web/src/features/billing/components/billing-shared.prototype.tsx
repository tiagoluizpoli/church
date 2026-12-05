// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
// Small pieces every variant reuses; each variant owns its own layout.
import { Copy, CreditCard, FileText, Landmark, QrCode } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  addDays,
  brl,
  day,
  daysBetween,
  longDay,
  moduleByKey,
  NEXT_BILL,
  previewLines,
  RANGES,
  rangeIndexOf,
  total,
} from '@/features/billing/billing.prototype.fixtures';
import type {
  BillStatusBadgeProps,
  MethodDialogProps,
  ModuleState,
  ModuleStatusBadgeProps,
  PaidModuleKey,
  PayDialogProps,
  Scenario,
  ScenarioProps,
  SwitchTermsInput,
} from '@/features/billing/billing.prototype.types';
import { cn } from '@/lib/utils';

export const isOverdue = (scenario: Scenario) =>
  scenario.current?.status === 'overdue';

/** Local, in-memory module switches for one scenario (no persistence: prototype). */
export function useModules(scenario: Scenario) {
  const [modules, setModules] = React.useState(scenario.modules);
  React.useEffect(() => setModules(scenario.modules), [scenario]);
  const set = (patch: Partial<Record<PaidModuleKey, ModuleState>>) =>
    setModules((previous) => ({ ...previous, ...patch }));
  const turnOn = (key: PaidModuleKey) => {
    const state = modules[key];
    if (state.status === 'ending')
      return set({ [key]: { ...state, status: 'on' } });
    if (!state.trialUsed)
      return set({
        [key]: {
          status: 'trial',
          trialUsed: true,
          trialEndsOn: addDays({ day: scenario.today, days: 29 }),
        },
      });
    return set({
      [key]: { status: 'on', trialUsed: true, chargeFrom: scenario.today },
    });
  };
  const turnOff = (key: PaidModuleKey) => {
    const state = modules[key];
    set({
      [key]: {
        ...state,
        status: state.status === 'trial' ? 'off' : 'ending',
        trialEndsOn: undefined,
      },
    });
  };
  const preview = previewLines({ modules, memberCount: scenario.memberCount });
  return {
    modules,
    setModules,
    turnOn,
    turnOff,
    preview,
    nextTotal: total(preview),
  };
}

export function ModuleStatusBadge({ state }: ModuleStatusBadgeProps) {
  if (state.status === 'trial')
    return (
      <Badge className="bg-sky-500/10 text-sky-700 dark:text-sky-300">
        Em teste até {day(state.trialEndsOn ?? '')}
      </Badge>
    );
  if (state.status === 'on')
    return (
      <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
        Ligado
      </Badge>
    );
  if (state.status === 'ending')
    return (
      <Badge className="bg-amber-500/10 text-amber-800 dark:text-amber-200">
        Desliga em 31 dez
      </Badge>
    );
  if (state.status === 'locked')
    return <Badge variant="destructive">Só leitura</Badge>;
  return <Badge variant="outline">Desligado</Badge>;
}

export function BillStatusBadge({ bill, today }: BillStatusBadgeProps) {
  if (bill.status === 'paid')
    return (
      <Badge className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
        Paga em {day(bill.paidOn ?? '')}
      </Badge>
    );
  if (bill.status === 'overdue')
    return (
      <Badge variant="destructive">
        Atrasada há {daysLate({ bill, today: today })} dias
      </Badge>
    );
  if (bill.status === 'preview') return <Badge variant="outline">Prévia</Badge>;
  return <Badge variant="secondary">Vence em {day(bill.dueOn)}</Badge>;
}

export const daysLate = ({ bill, today }: BillStatusBadgeProps) =>
  daysBetween({ from: bill.dueOn, to: today });

export function RangeChips({ scenario }: ScenarioProps) {
  return (
    <div className="flex flex-wrap gap-2">
      <HeaderStatChip
        testId="members"
        label="Membros hoje"
        value={scenario.memberCount}
      />
      <HeaderStatChip
        testId="range"
        label="Faixa"
        value={`${RANGES[rangeIndexOf(scenario.memberCount)].label} membros`}
      />
    </div>
  );
}

/** What turning a Module on or off means, in plain words (#1305). */
export function switchTerms({ key, state, scenario }: SwitchTermsInput) {
  const module = moduleByKey(key);
  const range = rangeIndexOf(scenario.memberCount);
  const price = `${brl(module.prices[range])}/mês`;
  if (state.status === 'ending')
    return {
      action: 'Manter ligado',
      points: ['Cancela o desligamento. Nada muda na sua fatura.'],
    };
  if (state.status === 'trial')
    return {
      action: 'Desligar agora',
      points: [
        'Desliga hoje e os dias de teste que faltam são perdidos.',
        'Os dados ficam guardados se você ligar de novo.',
      ],
    };
  if (state.status === 'on' || state.status === 'locked')
    return {
      action: 'Desligar',
      points: [
        'Continua funcionando até 31 de dezembro, que já está pago. Não há reembolso.',
        'Você pode desistir até lá. Os dados ficam guardados.',
        `A partir da fatura de janeiro, ${price} a menos.`,
      ],
    };
  if (!state.trialUsed) {
    const end = addDays({ day: scenario.today, days: 29 });
    return {
      action: 'Testar grátis por 30 dias',
      points: [
        `Grátis até ${longDay(end)}. Não precisa de forma de pagamento para testar.`,
        `Depois, ${price} para a sua faixa (${RANGES[range].label} membros). A primeira cobrança é proporcional aos dias.`,
        'Se desligar antes do fim do teste, não paga nada.',
        ...(module.needsSetup
          ? [
              'Depois de ligar, um passo a passo ajuda a configurar salas e pontos de entrada.',
            ]
          : []),
      ],
    };
  }
  const prorated = previewLines({
    modules: {
      scheduling: { status: 'off', trialUsed: true },
      kids: { status: 'off', trialUsed: true },
      [key]: { status: 'on', trialUsed: true, chargeFrom: scenario.today },
    },
    memberCount: scenario.memberCount,
  })[0];
  return {
    action: 'Ligar',
    points: [
      'O teste grátis deste módulo já foi usado.',
      `De hoje até 31 de dezembro: ${brl(prorated.amount)} na fatura de ${longDay(NEXT_BILL.issuedOn)}.`,
      `Depois, ${price} para a sua faixa (${RANGES[range].label} membros).`,
    ],
  };
}

export function PayDialog({ bill, open, onOpenChange }: PayDialogProps) {
  const copy = () => {
    void navigator.clipboard?.writeText(
      '00020126580014br.gov.bcb.pix0136prototype-1308',
    );
    toast.success('Código Pix copiado');
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pagar {bill.month.toLowerCase()}</DialogTitle>
          <DialogDescription>
            {brl(total(bill.lines))} · venceu em {longDay(bill.dueOn)}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="grid size-28 shrink-0 place-items-center border border-dashed text-muted-foreground">
              <QrCode className="size-16" />
            </div>
            <p className="text-muted-foreground text-sm">
              Aponte a câmera do app do banco para o código, ou copie o Pix
              copia e cola. A liberação é na hora em que o pagamento é
              confirmado.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={copy}>
              <Copy />
              Copiar Pix copia e cola
            </Button>
            <Button type="button" variant="outline">
              <FileText />
              Baixar boleto
            </Button>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const METHODS = [
  {
    kind: 'pix-auto',
    icon: Landmark,
    label: 'Pix Automático',
    hint: 'Você autoriza uma vez no app do banco e todo mês é debitado sozinho. Recomendado.',
  },
  {
    kind: 'card',
    icon: CreditCard,
    label: 'Cartão de crédito',
    hint: 'Cobrado todo mês no cartão.',
  },
  {
    kind: 'boleto',
    icon: FileText,
    label: 'Boleto ou Pix a cada mês',
    hint: 'Você recebe a fatura por e-mail e paga manualmente até o dia 10.',
  },
] as const;

export function MethodDialog({
  open,
  onOpenChange,
  current,
}: MethodDialogProps) {
  const [picked, setPicked] = React.useState<string>(current ?? 'pix-auto');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Forma de pagamento</DialogTitle>
          <DialogDescription>
            Vale para as próximas faturas. As que já foram emitidas não mudam.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-2">
          {METHODS.map(({ kind, icon: Icon, label, hint }) => (
            <button
              key={kind}
              type="button"
              onClick={() => setPicked(kind)}
              className={cn(
                'flex w-full items-start gap-3 border p-3 text-left',
                picked === kind
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:bg-muted/50',
              )}
            >
              <Icon className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="block font-medium text-sm">{label}</span>
                <span className="block text-muted-foreground text-xs">
                  {hint}
                </span>
              </span>
            </button>
          ))}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => {
              onOpenChange(false);
              toast.success('Forma de pagamento salva (protótipo)');
            }}
          >
            Continuar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One-line situation sentence shared by all billing variants. */
export function situation(scenario: Scenario) {
  const bill = scenario.current;
  if (
    bill?.status === 'overdue' &&
    scenario.lockOn &&
    scenario.today >= scenario.lockOn
  )
    return {
      tone: 'locked' as const,
      title: 'Módulos pagos em só leitura',
      text: `A fatura de ${bill.month.toLowerCase()} está atrasada há ${daysLate({ bill, today: scenario.today })} dias. A igreja continua usando o básico, nada foi apagado, e tudo volta assim que o pagamento for confirmado. Se ainda estiver em aberto em ${longDay(NEXT_BILL.issuedOn)}, os módulos bloqueados são desligados.`,
    };
  if (bill?.status === 'overdue')
    return {
      tone: 'overdue' as const,
      title: `Fatura atrasada há ${daysLate({ bill, today: scenario.today })} dias`,
      text: `O Pix Automático não conseguiu cobrar ${brl(total(bill.lines))}. Se não for paga até ${longDay(addDays({ day: scenario.lockOn ?? '', days: -1 }))}, os módulos pagos ficam só para leitura em ${longDay(scenario.lockOn ?? '')}.`,
    };
  if (scenario.rangeNotice === 'approaching')
    return {
      tone: 'info' as const,
      title: 'Perto da próxima faixa',
      text: `A igreja tem ${scenario.memberCount} membros. Ao passar de 500, cada módulo muda de preço na fatura seguinte (Escala de voluntários vai de R$ 99 para R$ 139). Nada é bloqueado por crescer.`,
    };
  if (scenario.rangeNotice === 'crossed')
    return {
      tone: 'info' as const,
      title: 'A igreja mudou de faixa',
      text: `Com ${scenario.memberCount} membros, a fatura de janeiro vai custar ${brl(total(previewLines({ modules: scenario.modules, memberCount: scenario.memberCount })))} em vez de ${brl(total(bill?.lines ?? []))}. A contagem vale no dia em que a fatura é emitida.`,
    };
  if (!scenario.method)
    return {
      tone: 'info' as const,
      title: 'Nenhuma forma de pagamento ainda',
      text: 'Não precisa para testar. Escolha uma antes do fim do teste, ou pague cada fatura com Pix ou boleto.',
    };
  return {
    tone: 'ok' as const,
    title: 'Tudo em dia',
    text: `Próxima fatura em ${longDay(NEXT_BILL.issuedOn)}, com vencimento em ${longDay(NEXT_BILL.dueOn)}.`,
  };
}

/** Grace Period ruler: due date → notices on D+7 and D+12 → Billing Lock on D+15. */
export function GraceRuler({ scenario }: ScenarioProps) {
  const bill = scenario.current;
  if (!bill || bill.status !== 'overdue') return null;
  const late = Math.min(daysLate({ bill, today: scenario.today }), 15);
  const marks = [
    { at: 0, label: `Vencimento · ${day(bill.dueOn)}` },
    { at: 7, label: `Aviso · ${day(addDays({ day: bill.dueOn, days: 7 }))}` },
    {
      at: 12,
      label: `Último aviso · ${day(addDays({ day: bill.dueOn, days: 12 }))}`,
    },
    {
      at: 15,
      label: `Só leitura · ${day(addDays({ day: bill.dueOn, days: 15 }))}`,
    },
  ];
  return (
    <div className="space-y-2 pt-2">
      <div className="relative h-2 bg-muted">
        <div
          className={cn(
            'absolute inset-y-0 left-0',
            late >= 15 ? 'bg-destructive' : 'bg-amber-500',
          )}
          style={{ width: `${(late / 15) * 100}%` }}
        />
        <div
          className="absolute -top-1 h-4 w-0.5 bg-foreground"
          style={{ left: `${(late / 15) * 100}%` }}
          title="Hoje"
        />
      </div>
      <div className="relative h-8 text-[11px] text-muted-foreground">
        {marks.map(({ at, label }) => (
          <span
            key={at}
            className={cn(
              'absolute whitespace-nowrap',
              at === 0
                ? ''
                : at === 15
                  ? '-translate-x-full'
                  : '-translate-x-1/2',
            )}
            style={{ left: `${(at / 15) * 100}%` }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
