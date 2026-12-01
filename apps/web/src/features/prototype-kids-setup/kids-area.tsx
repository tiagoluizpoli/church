// PROTOTYPE (wayfinder #1095): the Church-level "Kids" area as decided. Tabs under a header
// of counters; while setup has gaps, a "Configurar Kids" button at the end of the tab row
// opens the step-by-step "Vamos preparar o Kids" page, which only exists until setup is done.
import { Link } from '@tanstack/react-router';
import { CircleCheck, CircleDashed, ListChecks } from 'lucide-react';
import type { ReactNode } from 'react';
import { KidsLink, ProtoBar, useKidsNav } from './kit';
import { PointsTable, PosterScreen } from './points';
import { LiveViewSlot, RoomsTable } from './rooms';
import {
  ChildPage,
  ChildrenTable,
  GapFix,
  KidsSettings,
  useChecklist,
  useKidsTabs,
  VisitorsTable,
} from './screens';
import { useProto } from './store';
import { HeaderStatChip } from '@/components/header-stat-chip';
import { buttonVariants } from '@/components/ui/button';
import {
  WorkspaceIntroPanel,
  WorkspacePage,
} from '@/components/workspace-page';
import { cn } from '@/lib/utils';

interface StepProps {
  n: number;
  done: boolean;
  title: string;
  children: ReactNode;
}

const SECTIONS = [
  ['ao-vivo', 'Ao vivo'],
  ['salas', 'Salas'],
  ['pontos', 'Pontos de check-in'],
  ['criancas', 'Crianças'],
  ['visitantes', 'Visitantes'],
  ['config', 'Configurações'],
] as const;

function Screen() {
  const { tela, id } = useKidsNav();
  if (tela === 'cartaz') return <PosterScreen id={id} />;
  if (tela === 'criancas') return <ChildrenTable />;
  if (tela === 'crianca') return <ChildPage id={id} />;
  if (tela === 'visitantes') return <VisitorsTable />;
  if (tela === 'config') return <KidsSettings />;
  if (tela === 'salas') return <RoomsTable />;
  if (tela === 'pontos') return <PointsTable />;
  return <LiveViewSlot />;
}

export function KidsArea() {
  const { tela } = useKidsNav();
  const { open } = useChecklist();
  return (
    <WorkspacePage className="space-y-4 pb-28">
      {tela === 'preparar' && open ? <Prepare /> : <Area />}
      <ProtoBar />
    </WorkspacePage>
  );
}

function Counters() {
  const s = useProto();
  const live = s.points.filter((p) => !p.archived);
  return (
    <div className="flex flex-wrap gap-2">
      <HeaderStatChip
        testId="kids-rooms"
        label="Salas"
        value={s.rooms.length}
      />
      <HeaderStatChip testId="kids-points" label="Pontos" value={live.length} />
      <HeaderStatChip
        testId="kids-children"
        label="Crianças"
        value={s.children.length}
      />
      <HeaderStatChip
        testId="kids-visitors"
        label="Visitantes"
        value={s.visitors.length}
      />
    </div>
  );
}

function Area() {
  const section = useKidsTabs();
  const { open } = useChecklist();
  const current = section === 'inicio' ? 'ao-vivo' : section;
  return (
    <>
      <WorkspaceIntroPanel
        title="Kids"
        description="Check-in das crianças em todas as salas desta igreja."
        aside={<Counters />}
      />
      <nav
        aria-label="Áreas do Kids"
        className="flex items-end justify-between gap-3 border-border border-b"
      >
        <ul className="flex gap-1 overflow-x-auto pb-px">
          {SECTIONS.map(([tela, label]) => (
            <li key={tela}>
              <KidsLink
                tela={tela}
                className={cn(
                  '-mb-px inline-flex items-center whitespace-nowrap border-transparent border-b-2 px-3 py-2 text-muted-foreground text-sm no-underline hover:text-foreground',
                  current === tela && 'border-primary text-foreground',
                )}
              >
                {label}
              </KidsLink>
            </li>
          ))}
        </ul>
        {open ? (
          <Link
            to="/app/kids"
            search={{ v: 'A', f: 'dialogo', tela: 'preparar' }}
            className={cn(
              buttonVariants({ size: 'sm' }),
              'mb-1.5 shrink-0 gap-1.5',
            )}
          >
            <ListChecks className="size-4" />
            Configurar Kids · {open} {open === 1 ? 'pendente' : 'pendentes'}
          </Link>
        ) : null}
      </nav>
      <Screen />
    </>
  );
}

function Step({ n, done, title, children }: StepProps) {
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
      <span
        className={cn(
          'grid size-8 place-items-center rounded-full font-semibold text-sm tabular-nums',
          done
            ? 'bg-green-600/12 text-green-700 dark:text-green-400'
            : 'bg-primary/10 text-primary',
        )}
      >
        {done ? <CircleCheck className="size-4" aria-label="Feito" /> : n}
      </span>
      <div className="min-w-0 space-y-2 pb-6">
        <h3
          className={cn('pt-1 font-semibold', done && 'text-muted-foreground')}
        >
          {title}
        </h3>
        {children}
      </div>
    </li>
  );
}

/** "Vamos preparar o Kids": reached from the tab-row button, gone once nothing is missing. */
function Prepare() {
  const s = useProto();
  const { items } = useChecklist();
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const gaps = (id: string) =>
    byId[id]?.gaps.map((g) => (
      <p
        key={g.text}
        className="flex flex-wrap items-baseline gap-x-3 text-muted-foreground text-sm"
      >
        <CircleDashed className="size-3.5 self-center text-amber-700 dark:text-amber-400" />{' '}
        {g.text} <GapFix gap={g} />
      </p>
    ));
  const ministries = Object.values(s.checkinMinistries).map((m) => m.name);
  return (
    <>
      <WorkspaceIntroPanel
        title="Vamos preparar o Kids"
        description="O que falta para as famílias fazerem check-in. Dá para parar e voltar quando quiser; o que já estiver pronto já funciona. Esta página some quando tudo estiver pronto."
        aside={<KidsLink tela="ao-vivo">Voltar ao Kids</KidsLink>}
      />
      <ol className="surface-panel p-4">
        <Step n={1} done={byId.on.done} title="Ligar o check-in num ministério">
          {byId.on.done ? (
            <p className="text-muted-foreground text-sm">
              Ligado em {ministries.join(', ')}. Os líderes desse ministério
              cuidam do Kids.
            </p>
          ) : (
            <>
              <p className="text-sm">
                A administração da igreja liga em Ministério › Configurações ›
                Check-in do Kids.
              </p>
              {gaps('on')}
            </>
          )}
        </Step>
        <Step n={2} done={byId.rooms.done} title="Marcar as salas">
          <p className="text-sm">
            Na Estrutura do ministério, marque os setores que recebem crianças
            como sala e diga a idade de cada uma.
            {s.rooms.length
              ? ` Salas: ${s.rooms.map((r) => r.name).join(', ')}.`
              : ''}
          </p>
          {gaps('rooms')}
        </Step>
        <Step n={3} done={byId.points.done} title="Criar os pontos de check-in">
          <p className="text-sm">
            Um ponto para cada lugar onde as famílias chegam. Cada ponto tem um
            QR fixo para baixar e usar como quiser.
          </p>
          {gaps('points')}
          <PointsTable flat />
        </Step>
        <Step n={4} done={byId.shifts.done} title="Publicar a escala das salas">
          <p className="text-sm">
            Uma sala abre sozinha quando tem um turno publicado. Escale como já
            faz hoje.
          </p>
          {gaps('shifts')}
        </Step>
        {byId.dropped ? (
          <Step n={5} done={false} title="Rever salas fixas removidas">
            {gaps('dropped')}
          </Step>
        ) : null}
      </ol>
      <p className="text-muted-foreground text-sm">
        As configurações já vêm com valores comuns (chamada sem resposta em 2
        min, 30 min para levar à sala).{' '}
        <KidsLink tela="config">Ver configurações</KidsLink>
      </p>
    </>
  );
}
