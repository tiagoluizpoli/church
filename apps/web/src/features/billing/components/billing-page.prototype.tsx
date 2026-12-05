// PROTOTYPE (#1308 Module and billing screens): throwaway, lives only on prototype/1308-module-billing-screens.
// Three variants of the Finance billing page, switchable via ?variant= (A panels, B timeline, C situation first), and ?state= picks the scenario.
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Download,
  Info,
  Lock,
  Receipt,
} from 'lucide-react';
import * as React from 'react';
import {
  PrototypeSwitcher,
  usePrototypeParams,
} from '@/components/prototype-switcher';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import {
  brl,
  day,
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
  Bill,
  Scenario,
} from '@/features/billing/billing.prototype.types';
import {
  BillStatusBadge,
  GraceRuler,
  MethodDialog,
  ModuleStatusBadge,
  PayDialog,
  RangeChips,
  situation,
} from '@/features/billing/components/billing-shared.prototype';
import { cn } from '@/lib/utils';

const VARIANTS = [
  { key: 'A', name: 'Painéis' },
  { key: 'B', name: 'Linha do tempo' },
  { key: 'C', name: 'Situação primeiro' },
];
const STATES = SCENARIOS.map(({ key, name }) => ({ key, name }));

const nextBill = (scenario: Scenario): Bill => ({
  ...NEXT_BILL,
  status: 'preview',
  lines: previewLines(scenario.modules, scenario.memberCount),
});

export function BillingPagePrototype() {
  const { variant, state } = usePrototypeParams({
    variants: VARIANTS,
    states: STATES,
  });
  const scenario = scenarioOf(state);
  return (
    <WorkspacePage>
      <WorkspaceIntroPanel
        title="Faturamento"
        description="Quanto a igreja paga, quando vence e como paga. A fatura sai todo dia 1º, com os módulos ligados e a faixa de membros daquele dia, e vence no dia 10."
        aside={<RangeChips scenario={scenario} />}
      />
      {variant === 'A' ? <PanelsVariant scenario={scenario} /> : null}
      {variant === 'B' ? <TimelineVariant scenario={scenario} /> : null}
      {variant === 'C' ? <SituationVariant scenario={scenario} /> : null}
      <PrototypeSwitcher variants={VARIANTS} states={STATES} />
    </WorkspacePage>
  );
}

function usePayment() {
  const [paying, setPaying] = React.useState(false);
  const [method, setMethod] = React.useState(false);
  return { paying, setPaying, method, setMethod };
}

function BillLines({
  bill,
  compact = false,
}: {
  bill: Bill;
  compact?: boolean;
}) {
  if (!bill.lines.length)
    return (
      <p className="text-muted-foreground text-sm">
        Nada a cobrar nesta fatura.
      </p>
    );
  return (
    <ul className={cn('space-y-2 text-sm', compact && 'space-y-1')}>
      {bill.lines.map((line) => (
        <li
          key={line.label + line.detail}
          className="flex justify-between gap-3"
        >
          <span>
            {line.label}
            {compact ? null : (
              <span className="block text-muted-foreground text-xs">
                {line.detail}
              </span>
            )}
          </span>
          <span className="tabular-nums">{brl(line.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

function MethodSummary({
  scenario,
  onChange,
}: {
  scenario: Scenario;
  onChange: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="font-medium text-sm">
          {scenario.method?.label ?? 'Nenhuma forma de pagamento'}
        </p>
        <p className="text-muted-foreground text-xs">
          {scenario.method?.detail ??
            'Cada fatura pode ser paga com Pix ou boleto.'}
        </p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onChange}>
        {scenario.method ? 'Trocar' : 'Escolher'}
      </Button>
    </div>
  );
}

function SituationAlert({ scenario }: { scenario: Scenario }) {
  const { tone, title, text } = situation(scenario);
  if (tone === 'ok') return null;
  const Icon =
    tone === 'locked' ? Lock : tone === 'overdue' ? AlertTriangle : Info;
  return (
    <Alert
      variant={tone === 'info' ? 'default' : 'destructive'}
      className="surface-panel"
    >
      <Icon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {text}
        <GraceRuler scenario={scenario} />
      </AlertDescription>
    </Alert>
  );
}

/* ───────────────────────── A · Panels: current | next, method, history table ───────────────────────── */

const HISTORY_COLUMNS = [
  { id: 'month', name: 'Mês', isRowHeader: true },
  { id: 'modules', name: 'Módulos' },
  { id: 'amount', name: 'Valor' },
  { id: 'status', name: 'Situação' },
  { id: 'actions', name: 'Documentos' },
];

function PanelsVariant({ scenario }: { scenario: Scenario }) {
  const pay = usePayment();
  const current = scenario.current;
  const next = nextBill(scenario);
  return (
    <>
      <SituationAlert scenario={scenario} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card
          className={cn(
            'surface-panel',
            current?.status === 'overdue' && 'ring-1 ring-destructive/40',
          )}
        >
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Fatura atual</h2>
              {current ? (
                <BillStatusBadge bill={current} today={scenario.today} />
              ) : null}
            </div>
            {current ? (
              <>
                <p className="font-semibold text-3xl tabular-nums">
                  {brl(total(current.lines))}
                </p>
                <p className="text-muted-foreground text-xs">
                  {current.month} · emitida em {longDay(current.issuedOn)} ·
                  vence em {longDay(current.dueOn)}
                </p>
                <BillLines bill={current} />
                <div className="flex flex-wrap gap-2 pt-1">
                  {current.status === 'overdue' ? (
                    <Button type="button" onClick={() => pay.setPaying(true)}>
                      Pagar agora
                    </Button>
                  ) : null}
                  <Button type="button" variant="outline" size="sm">
                    <Download />
                    Nota fiscal
                  </Button>
                </div>
              </>
            ) : (
              <p className="text-muted-foreground text-sm">
                Nenhuma fatura ainda. Módulos em teste não são cobrados.
              </p>
            )}
          </CardContent>
        </Card>
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">Próxima fatura</h2>
              <Badge variant="outline">
                Prévia · pode mudar até {day(NEXT_BILL.issuedOn)}
              </Badge>
            </div>
            <p className="font-semibold text-3xl tabular-nums">
              {brl(total(next.lines))}
            </p>
            <p className="text-muted-foreground text-xs">
              {next.month} · emitida em {longDay(next.issuedOn)} · vence em{' '}
              {longDay(next.dueOn)}
            </p>
            <BillLines bill={next} />
          </CardContent>
        </Card>
      </div>
      <Card className="surface-panel">
        <CardContent className="space-y-3">
          <h2 className="font-semibold">Forma de pagamento</h2>
          <MethodSummary
            scenario={scenario}
            onChange={() => pay.setMethod(true)}
          />
        </CardContent>
      </Card>
      {scenario.history.length ? (
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <h2 className="font-semibold">Faturas anteriores</h2>
            <DataTable
              aria-label="Faturas anteriores"
              columns={HISTORY_COLUMNS}
              items={scenario.history}
              rowId={({ item }) => item.month}
              renderCell={({ item, column }) => {
                if (column.id === 'month')
                  return <span className="font-medium">{item.month}</span>;
                if (column.id === 'modules')
                  return (
                    <span className="text-muted-foreground">
                      {item.lines.map(({ label }) => label).join(', ')}
                    </span>
                  );
                if (column.id === 'amount')
                  return (
                    <span className="tabular-nums">
                      {brl(total(item.lines))}
                    </span>
                  );
                if (column.id === 'status')
                  return <BillStatusBadge bill={item} today={scenario.today} />;
                return (
                  <Button type="button" variant="ghost" size="sm">
                    <Download />
                    Nota fiscal
                  </Button>
                );
              }}
              renderMobileCard={({ item }) => (
                <div className="surface-subtle workspace-panel flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.month}</p>
                    <p className="text-muted-foreground text-sm tabular-nums">
                      {brl(total(item.lines))}
                    </p>
                  </div>
                  <BillStatusBadge bill={item} today={scenario.today} />
                </div>
              )}
            />
          </CardContent>
        </Card>
      ) : null}
      {current ? (
        <PayDialog
          bill={current}
          open={pay.paying}
          onOpenChange={pay.setPaying}
        />
      ) : null}
      <MethodDialog
        open={pay.method}
        onOpenChange={pay.setMethod}
        current={scenario.method?.kind}
      />
    </>
  );
}

/* ───────────────────────── B · Timeline: next → current → past, side column for method/range ───────────────────────── */

function TimelineVariant({ scenario }: { scenario: Scenario }) {
  const pay = usePayment();
  const bills = [
    nextBill(scenario),
    ...(scenario.current ? [scenario.current] : []),
    ...scenario.history,
  ];
  const [open, setOpen] = React.useState<string | null>(
    scenario.current?.status === 'overdue'
      ? scenario.current.month
      : bills[0].month,
  );
  const range = rangeIndexOf(scenario.memberCount);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <Card className="surface-panel">
        <CardContent>
          <ol className="relative space-y-1 border-l pl-6">
            {bills.map((bill) => {
              const expanded = open === bill.month;
              const Dot =
                bill.status === 'paid'
                  ? CheckCircle2
                  : bill.status === 'overdue'
                    ? AlertTriangle
                    : CircleDot;
              return (
                <li key={bill.month} className="relative">
                  <Dot
                    className={cn(
                      'absolute top-3 -left-[33px] size-4 bg-card',
                      bill.status === 'paid' && 'text-emerald-600',
                      bill.status === 'overdue' && 'text-destructive',
                      bill.status === 'preview' && 'text-muted-foreground',
                    )}
                  />
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : bill.month)}
                    className="flex w-full items-center gap-3 py-2.5 text-left"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{bill.month}</span>
                      <span className="ml-2 text-muted-foreground text-xs">
                        vence {day(bill.dueOn)}
                      </span>
                    </span>
                    <BillStatusBadge bill={bill} today={scenario.today} />
                    <span className="w-24 text-right font-medium tabular-nums">
                      {brl(total(bill.lines))}
                    </span>
                    <ChevronDown
                      className={cn(
                        'size-4 text-muted-foreground transition-transform',
                        expanded && 'rotate-180',
                      )}
                    />
                  </button>
                  {expanded ? (
                    <div className="space-y-3 pb-4">
                      {bill.status === 'overdue' ? (
                        <div className="space-y-2 bg-destructive/5 p-3">
                          <p className="text-sm">{situation(scenario).text}</p>
                          <GraceRuler scenario={scenario} />
                          <Button
                            type="button"
                            onClick={() => pay.setPaying(true)}
                          >
                            Pagar agora
                          </Button>
                        </div>
                      ) : null}
                      {bill.status === 'preview' ? (
                        <p className="text-muted-foreground text-xs">
                          Prévia com os módulos e os membros de hoje. O valor
                          final sai em {longDay(bill.issuedOn)}.
                        </p>
                      ) : null}
                      <BillLines bill={bill} />
                      {bill.status !== 'preview' ? (
                        <Button type="button" variant="ghost" size="sm">
                          <Download />
                          Nota fiscal
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </CardContent>
      </Card>
      <div className="space-y-4">
        <Card className="surface-panel">
          <CardContent className="space-y-3">
            <h2 className="font-semibold text-sm">Forma de pagamento</h2>
            <MethodSummary
              scenario={scenario}
              onChange={() => pay.setMethod(true)}
            />
          </CardContent>
        </Card>
        <Card className="surface-panel">
          <CardContent className="space-y-2">
            <h2 className="font-semibold text-sm">Módulos</h2>
            {PAID_MODULES.map((module) => (
              <div
                key={module.key}
                className="flex items-center justify-between gap-2 text-sm"
              >
                <span>{module.name}</span>
                <ModuleStatusBadge state={scenario.modules[module.key]} />
              </div>
            ))}
          </CardContent>
        </Card>
        {scenario.rangeNotice ? (
          <Card className="surface-panel">
            <CardContent className="space-y-1">
              <h2 className="font-semibold text-sm">
                {situation(scenario).title}
              </h2>
              <p className="text-muted-foreground text-xs">
                {situation(scenario).text}
              </p>
              <p className="pt-1 text-xs">
                Faixa de hoje: {RANGES[range].label} membros
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
      {scenario.current ? (
        <PayDialog
          bill={scenario.current}
          open={pay.paying}
          onOpenChange={pay.setPaying}
        />
      ) : null}
      <MethodDialog
        open={pay.method}
        onOpenChange={pay.setMethod}
        current={scenario.method?.kind}
      />
    </div>
  );
}

/* ───────────────────────── C · Situation first: one answer, then tabs ───────────────────────── */

function SituationVariant({ scenario }: { scenario: Scenario }) {
  const pay = usePayment();
  const { tone, title, text } = situation(scenario);
  const next = nextBill(scenario);
  const range = rangeIndexOf(scenario.memberCount);
  const Icon =
    tone === 'ok'
      ? CheckCircle2
      : tone === 'locked'
        ? Lock
        : tone === 'overdue'
          ? AlertTriangle
          : Info;
  return (
    <>
      <Card
        className={cn(
          'surface-panel',
          tone === 'overdue' && 'bg-amber-500/8',
          tone === 'locked' && 'bg-destructive/5',
        )}
      >
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-start gap-4">
            <Icon
              className={cn(
                'mt-1 size-8 shrink-0',
                tone === 'ok' && 'text-emerald-600',
                tone === 'overdue' && 'text-amber-600',
                tone === 'locked' && 'text-destructive',
                tone === 'info' && 'text-sky-600',
              )}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="font-semibold text-2xl">{title}</h2>
              <p className="max-w-3xl text-muted-foreground">{text}</p>
            </div>
            {scenario.current?.status === 'overdue' ? (
              <Button
                type="button"
                size="lg"
                onClick={() => pay.setPaying(true)}
              >
                Pagar {brl(total(scenario.current.lines))}
              </Button>
            ) : (
              <div className="text-right">
                <p className="text-muted-foreground text-xs">
                  Próxima fatura · {day(NEXT_BILL.issuedOn)}
                </p>
                <p className="font-semibold text-2xl tabular-nums">
                  {brl(total(next.lines))}
                </p>
              </div>
            )}
          </div>
          <GraceRuler scenario={scenario} />
        </CardContent>
      </Card>
      <Tabs defaultValue="next">
        <TabsList>
          <TabsTrigger value="next">Próxima fatura</TabsTrigger>
          <TabsTrigger value="bills">Faturas</TabsTrigger>
          <TabsTrigger value="method">Forma de pagamento</TabsTrigger>
          <TabsTrigger value="range">Faixa de membros</TabsTrigger>
        </TabsList>
        <TabsContent value="next">
          <Card className="surface-panel">
            <CardContent className="max-w-2xl space-y-3">
              <p className="text-muted-foreground text-xs">
                {next.month} · emitida em {longDay(next.issuedOn)} · vence em{' '}
                {longDay(next.dueOn)}. Prévia com os módulos e os membros de
                hoje.
              </p>
              <BillLines bill={next} />
              <div className="flex justify-between border-t pt-3 font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{brl(total(next.lines))}</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="bills">
          <Card className="surface-panel">
            <CardContent className="divide-y">
              {[
                ...(scenario.current ? [scenario.current] : []),
                ...scenario.history,
              ].map((bill) => (
                <div
                  key={bill.month}
                  className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <Receipt className="size-4 text-muted-foreground" />
                  <span className="flex-1 font-medium text-sm">
                    {bill.month}
                  </span>
                  <BillStatusBadge bill={bill} today={scenario.today} />
                  <span className="w-24 text-right text-sm tabular-nums">
                    {brl(total(bill.lines))}
                  </span>
                  <Button type="button" variant="ghost" size="sm">
                    <Download />
                    Nota
                  </Button>
                </div>
              ))}
              {!scenario.current ? (
                <p className="text-muted-foreground text-sm">
                  Nenhuma fatura ainda.
                </p>
              ) : null}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="method">
          <Card className="surface-panel">
            <CardContent className="max-w-2xl">
              <MethodSummary
                scenario={scenario}
                onChange={() => pay.setMethod(true)}
              />
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="range">
          <Card className="surface-panel">
            <CardContent className="space-y-3">
              <p className="text-sm">
                A igreja tem{' '}
                <span className="font-semibold">
                  {scenario.memberCount} membros
                </span>{' '}
                hoje. Contamos todos os membros ativos no dia em que a fatura é
                emitida; crescer nunca bloqueia nada.
              </p>
              <table className="w-full max-w-2xl text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground text-xs">
                    <th className="py-1 font-normal">Faixa</th>
                    {PAID_MODULES.map((m) => (
                      <th key={m.key} className="py-1 text-right font-normal">
                        {m.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {RANGES.map((r, index) => (
                    <tr
                      key={r.label}
                      className={cn(
                        'border-t',
                        index === range && 'bg-primary/8 font-semibold',
                      )}
                    >
                      <td className="py-1.5">
                        {r.label} membros{index === range ? ' · hoje' : ''}
                      </td>
                      {PAID_MODULES.map((m) => (
                        <td
                          key={m.key}
                          className="py-1.5 text-right tabular-nums"
                        >
                          {brl(m.prices[index])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      {scenario.current ? (
        <PayDialog
          bill={scenario.current}
          open={pay.paying}
          onOpenChange={pay.setPaying}
        />
      ) : null}
      <MethodDialog
        open={pay.method}
        onOpenChange={pay.setMethod}
        current={scenario.method?.kind}
      />
    </>
  );
}
