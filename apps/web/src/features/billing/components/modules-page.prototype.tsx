// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
// Three variants of the Owner's Module catalog, switchable via ?variant= (A cards, B table, C live bill), and ?state= picks the scenario.
import { ArrowRight, Check, ChevronDown, Lock, Sparkles } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  addDays,
  brl,
  CORE,
  longDay,
  NEXT_BILL,
  PAID_MODULES,
  previewLines,
  RANGES,
  rangeIndexOf,
  SCENARIOS,
  scenarioOf,
  total,
} from '@/features/billing/billing.prototype.fixtures';
import type {
  BlockedInput,
  CoreListProps,
  ModuleCardProps,
  ModuleState,
  PaidModuleKey,
  PriceLadderProps,
  ScenarioProps,
} from '@/features/billing/billing.prototype.types';
import {
  isOverdue,
  ModuleStatusBadge,
  RangeChips,
  switchTerms,
  useModules,
} from '@/features/billing/components/billing-shared.prototype';
import { cn } from '@/lib/utils';

const VARIANTS = [
  { key: 'A', name: 'Cartões' },
  { key: 'B', name: 'Tabela' },
  { key: 'C', name: 'Fatura ao vivo' },
];
const STATES = SCENARIOS.map(({ key, name }) => ({ key, name }));

export function ModulesPagePrototype() {
  const { variant, state } = usePrototypeParams({
    variants: VARIANTS,
    states: STATES,
  });
  const scenario = scenarioOf(state);
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title="Módulos"
        description="Escolha o que a sua igreja usa. O básico está sempre incluído; cada módulo extra tem um preço por mês que depende de quantos membros a igreja tem."
        aside={<RangeChips scenario={scenario} />}
      />
      {isOverdue(scenario) ? <OverdueNotice scenario={scenario} /> : null}
      {variant === 'A' ? <CardsVariant scenario={scenario} /> : null}
      {variant === 'B' ? <TableVariant scenario={scenario} /> : null}
      {variant === 'C' ? <LiveBillVariant scenario={scenario} /> : null}
      <PrototypeSwitcher variants={VARIANTS} states={STATES} />
    </WorkspacePage>
  );
}

function OverdueNotice({ scenario }: ScenarioProps) {
  const locked = scenario.modules.scheduling.status === 'locked';
  return (
    <Alert variant="destructive" className="surface-panel">
      <Lock />
      <AlertTitle>
        {locked ? 'Módulos pagos em só leitura' : 'Há uma fatura atrasada'}
      </AlertTitle>
      <AlertDescription>
        Enquanto a fatura de dezembro não for paga, não dá para ligar módulos
        nem começar testes. Quem cuida das finanças vê como pagar em
        Faturamento.
      </AlertDescription>
    </Alert>
  );
}

function CoreList({ className }: CoreListProps) {
  return (
    <Card className={cn('surface-panel', className)}>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Sempre incluído</h2>
          <Badge variant="outline">Sem custo</Badge>
        </div>
        <ul className="grid gap-2 sm:grid-cols-3">
          {CORE.map(({ name, includes }) => (
            <li key={name} className="flex gap-2 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />
              <span>
                <span className="font-medium">{name}</span>
                <span className="block text-muted-foreground text-xs">
                  {includes}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function PriceLadder({ module, count }: PriceLadderProps) {
  const current = rangeIndexOf(count);
  return (
    <table className="w-full text-xs">
      <tbody>
        {RANGES.map((range, index) => (
          <tr
            key={range.label}
            className={cn(index === current && 'bg-primary/8 font-semibold')}
          >
            <td className="py-1 pl-2">
              {range.label} membros{index === current ? ' · sua faixa' : ''}
            </td>
            <td className="py-1 pr-2 text-right tabular-nums">
              {brl(module.prices[index])}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const blocked = ({ scenario, state }: BlockedInput) =>
  isOverdue(scenario) && (state.status === 'off' || state.status === 'ending');

/* ───────────────────────── A · Cards: confirm inside the card ───────────────────────── */

function CardsVariant({ scenario }: ScenarioProps) {
  const { modules, turnOn, turnOff, nextTotal } = useModules(scenario);
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {PAID_MODULES.map((module) => (
          <ModuleCard
            key={module.key}
            module={module}
            state={modules[module.key]}
            scenario={scenario}
            onConfirm={() => {
              const on = ['off', 'ending'].includes(modules[module.key].status);
              (on ? turnOn : turnOff)(module.key);
              toast.success(
                on
                  ? `${module.name} ligado`
                  : `${module.name}: desligamento agendado`,
              );
            }}
          />
        ))}
      </div>
      <p className="px-1 text-muted-foreground text-sm">
        Prévia da fatura de {longDay(NEXT_BILL.issuedOn)}:{' '}
        <span className="font-medium text-foreground tabular-nums">
          {brl(nextTotal)}
        </span>
      </p>
      <CoreList />
    </>
  );
}

function ModuleCard({ module, state, scenario, onConfirm }: ModuleCardProps) {
  const [confirming, setConfirming] = React.useState(false);
  const [ladder, setLadder] = React.useState(false);
  const terms = switchTerms({ key: module.key, state, scenario });
  const price = module.prices[rangeIndexOf(scenario.memberCount)];
  const turningOn = state.status === 'off' || state.status === 'ending';
  return (
    <Card
      className={cn('surface-panel', state.status === 'locked' && 'opacity-80')}
    >
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-lg">{module.name}</h2>
            <p className="text-muted-foreground text-sm">{module.pitch}</p>
          </div>
          <ModuleStatusBadge state={state} />
        </div>
        {confirming ? (
          <div className="space-y-3 border-primary border-l-2 bg-muted/40 p-3">
            <p className="font-medium text-sm">{terms.action}?</p>
            <ul className="space-y-1.5 text-sm">
              {terms.points.map((point) => (
                <li key={point} className="flex gap-2">
                  <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  {point}
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Button
                type="button"
                variant={turningOn ? 'default' : 'destructive'}
                onClick={() => {
                  setConfirming(false);
                  onConfirm();
                }}
              >
                Confirmar
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setConfirming(false)}
              >
                Voltar
              </Button>
            </div>
          </div>
        ) : (
          <>
            <ul className="flex flex-wrap gap-1.5">
              {module.includes.map((item) => (
                <Badge key={item} variant="secondary">
                  {item}
                </Badge>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-semibold text-2xl tabular-nums">
                  {brl(price)}
                  <span className="font-normal text-muted-foreground text-sm">
                    /mês
                  </span>
                </p>
                <button
                  type="button"
                  className="flex items-center gap-1 text-muted-foreground text-xs underline-offset-2 hover:underline"
                  onClick={() => setLadder(!ladder)}
                >
                  Preço para {RANGES[rangeIndexOf(scenario.memberCount)].label}{' '}
                  membros · ver todas as faixas
                  <ChevronDown
                    className={cn(
                      'size-3 transition-transform',
                      ladder && 'rotate-180',
                    )}
                  />
                </button>
              </div>
              <Button
                type="button"
                variant={turningOn ? 'default' : 'outline'}
                disabled={blocked({ scenario, state: state })}
                onClick={() => setConfirming(true)}
              >
                {!state.trialUsed && turningOn ? <Sparkles /> : null}
                {terms.action}
              </Button>
            </div>
            {ladder ? (
              <PriceLadder module={module} count={scenario.memberCount} />
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────── B · Table: switch opens a dialog ───────────────────────── */

const COLUMNS = [
  { id: 'name', name: 'Módulo', isRowHeader: true },
  { id: 'status', name: 'Situação' },
  { id: 'price', name: 'Preço por mês' },
  { id: 'next', name: `Na fatura de ${longDay(NEXT_BILL.issuedOn)}` },
  { id: 'actions', name: 'Ligado' },
];

function TableVariant({ scenario }: ScenarioProps) {
  const { modules, turnOn, turnOff, preview, nextTotal } = useModules(scenario);
  const [asking, setAsking] = React.useState<PaidModuleKey | null>(null);
  const range = rangeIndexOf(scenario.memberCount);
  const lineFor = (key: PaidModuleKey) => {
    const lines = preview.filter(
      ({ label }) => label === PAID_MODULES.find((m) => m.key === key)?.name,
    );
    return lines.length ? brl(total(lines)) : '—';
  };
  const rows = PAID_MODULES.map((module) => ({
    ...module,
    state: modules[module.key],
  }));
  const toggle = (key: PaidModuleKey) => (
    <Switch
      checked={['on', 'trial', 'locked'].includes(modules[key].status)}
      disabled={blocked({ scenario, state: modules[key] })}
      onCheckedChange={() => setAsking(key)}
      aria-label={`Ligar ou desligar ${PAID_MODULES.find((m) => m.key === key)?.name}`}
    />
  );
  const askingTerms = asking
    ? switchTerms({ key: asking, state: modules[asking], scenario })
    : null;
  return (
    <>
      <Card className="surface-panel">
        <CardContent className="space-y-3">
          <DataTable
            aria-label="Módulos"
            columns={COLUMNS}
            items={rows}
            rowId={({ item }) => item.key}
            dependencies={[modules]}
            renderCell={({ item, column }) => {
              if (column.id === 'name')
                return (
                  <span>
                    <span className="font-medium">{item.name}</span>{' '}
                    <span className="text-muted-foreground text-xs">
                      · {item.includes.join(', ')}
                    </span>
                  </span>
                );
              if (column.id === 'status')
                return <ModuleStatusBadge state={item.state} />;
              if (column.id === 'price')
                return (
                  <span className="tabular-nums">
                    {brl(item.prices[range])}
                  </span>
                );
              if (column.id === 'next')
                return (
                  <span className="tabular-nums">{lineFor(item.key)}</span>
                );
              return toggle(item.key);
            }}
            renderMobileCard={({ item }) => (
              <div className="surface-subtle workspace-panel flex items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="font-medium">{item.name}</p>
                  <p className="text-muted-foreground text-sm tabular-nums">
                    {brl(item.prices[range])}/mês ·{' '}
                    <ModuleStatusBadge state={item.state} />
                  </p>
                </div>
                {toggle(item.key)}
              </div>
            )}
          />
          <div className="flex justify-between border-t pt-3 text-sm">
            <span className="text-muted-foreground">
              Prévia da fatura de {longDay(NEXT_BILL.issuedOn)} · faixa{' '}
              {RANGES[range].label} membros
            </span>
            <span className="font-semibold tabular-nums">{brl(nextTotal)}</span>
          </div>
        </CardContent>
      </Card>
      <CoreList />
      <Dialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {askingTerms?.action}:{' '}
              {PAID_MODULES.find((m) => m.key === asking)?.name}
            </DialogTitle>
            <DialogDescription>
              Confira o que muda antes de confirmar.
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <ul className="list-disc space-y-1.5 pl-5 text-sm">
              {askingTerms?.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setAsking(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!asking) return;
                (['off', 'ending'].includes(modules[asking].status)
                  ? turnOn
                  : turnOff)(asking);
                setAsking(null);
              }}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ───────────────────────── C · Live bill: pick, see the bill change, confirm once ───────────────────────── */

function LiveBillVariant({ scenario }: ScenarioProps) {
  const { modules, setModules, nextTotal } = useModules(scenario);
  const [draft, setDraft] = React.useState(modules);
  React.useEffect(() => setDraft(modules), [modules]);
  const drafted = previewLines({
    modules: draft,
    memberCount: scenario.memberCount,
  });
  const changed = PAID_MODULES.filter(
    ({ key }) => draft[key].status !== modules[key].status,
  );
  const pick = (key: PaidModuleKey) => {
    const state = modules[key];
    const isOn = ['on', 'trial', 'locked'].includes(draft[key].status);
    const next: ModuleState = isOn
      ? {
          ...state,
          status:
            state.status === 'trial'
              ? 'off'
              : state.status === 'off'
                ? 'off'
                : 'ending',
          trialEndsOn: undefined,
        }
      : state.status === 'ending'
        ? { ...state, status: 'on' }
        : state.trialUsed
          ? { status: 'on', trialUsed: true, chargeFrom: scenario.today }
          : {
              status: 'trial',
              trialUsed: true,
              trialEndsOn: addDays({ day: scenario.today, days: 29 }),
            };
    setDraft({ ...draft, [key]: next });
  };
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="space-y-4">
        <Card className="surface-panel">
          <CardContent className="divide-y">
            {PAID_MODULES.map((module) => {
              const isOn = ['on', 'trial', 'locked'].includes(
                draft[module.key].status,
              );
              const dirty =
                draft[module.key].status !== modules[module.key].status;
              return (
                <div
                  key={module.key}
                  className={cn(
                    'flex items-start gap-4 py-4 first:pt-0 last:pb-0',
                    blocked({ scenario, state: modules[module.key] }) &&
                      'cursor-not-allowed opacity-60',
                  )}
                >
                  <Switch
                    checked={isOn}
                    disabled={blocked({ scenario, state: modules[module.key] })}
                    onCheckedChange={() => pick(module.key)}
                    className="mt-1"
                  />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">{module.name}</span>
                      <ModuleStatusBadge state={draft[module.key]} />
                      {dirty ? (
                        <Badge className="bg-primary/10 text-primary">
                          Mudança não salva
                        </Badge>
                      ) : null}
                    </span>
                    <span className="block text-muted-foreground text-sm">
                      {module.pitch}
                    </span>
                    {dirty ? (
                      <ul className="space-y-1 pt-1 text-sm">
                        {switchTerms({
                          key: module.key,
                          state: modules[module.key],
                          scenario,
                        }).points.map((point) => (
                          <li key={point}>· {point}</li>
                        ))}
                      </ul>
                    ) : null}
                  </span>
                  <span className="shrink-0 text-right font-medium tabular-nums">
                    {brl(module.prices[rangeIndexOf(scenario.memberCount)])}
                    <span className="block font-normal text-muted-foreground text-xs">
                      por mês
                    </span>
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <CoreList />
      </div>
      <Card className="surface-panel xl:sticky xl:top-4">
        <CardContent className="space-y-3">
          <div>
            <h2 className="font-semibold">
              Fatura de {longDay(NEXT_BILL.issuedOn)}
            </h2>
            <p className="text-muted-foreground text-xs">
              Vence em {longDay(NEXT_BILL.dueOn)} · faixa{' '}
              {RANGES[rangeIndexOf(scenario.memberCount)].label} membros
            </p>
          </div>
          <ul className="space-y-2 text-sm">
            {drafted.length ? (
              drafted.map((line) => (
                <li
                  key={line.label + line.detail}
                  className="flex justify-between gap-3"
                >
                  <span>
                    {line.label}
                    <span className="block text-muted-foreground text-xs">
                      {line.detail}
                    </span>
                  </span>
                  <span className="tabular-nums">{brl(line.amount)}</span>
                </li>
              ))
            ) : (
              <li className="text-muted-foreground">
                Nada a cobrar nesta fatura.
              </li>
            )}
          </ul>
          <div className="flex items-baseline justify-between border-t pt-3">
            <span className="text-sm">Total</span>
            <span className="text-right">
              {changed.length ? (
                <span className="mr-2 text-muted-foreground text-sm tabular-nums line-through">
                  {brl(nextTotal)}
                </span>
              ) : null}
              <span className="font-semibold text-xl tabular-nums">
                {brl(total(drafted))}
              </span>
            </span>
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              className="flex-1"
              disabled={!changed.length}
              onClick={() => {
                setModules(draft);
                toast.success('Módulos atualizados');
              }}
            >
              Confirmar{' '}
              {changed.length
                ? `${changed.length} mudança${changed.length > 1 ? 's' : ''}`
                : ''}
            </Button>
            {changed.length ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setDraft(modules)}
              >
                Desfazer
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
