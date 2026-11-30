// PROTOTYPE (wayfinder #1095): the Church-level "Kids" area in three layouts (?v=A|B|C).
// A: intro panel with the open checklist gaps, then underline tabs.
// B: a settings-style left menu, "Configurar Kids" as its own page.
// C: a guided stepper until setup is complete, then the same tabs as A.
import { Link } from '@tanstack/react-router';
import { CircleCheck, CircleDashed } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { KidsLink, ProtoBar, useKidsNav } from './kit';
import { PointPage, PointsTable, PosterScreen } from './points';
import { LiveViewSlot, RoomsTable } from './rooms';
import {
  Checklist,
  ChildPage,
  ChildrenTable,
  GapFix,
  KidsSettings,
  useChecklist,
  useKidsTabs,
  VisitorsTable,
} from './screens';
import { useProto } from './store';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

interface TabsProps {
  withSetup?: boolean;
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
  const { tela, id, f } = useKidsNav();
  if (tela === 'ponto' && f === 'pagina') return <PointPage id={id} />;
  if (tela === 'cartaz') return <PosterScreen id={id} />;
  if (tela === 'criancas') return <ChildrenTable />;
  if (tela === 'crianca') return <ChildPage id={id} />;
  if (tela === 'visitantes') return <VisitorsTable />;
  if (tela === 'config') return <KidsSettings />;
  if (tela === 'salas') return <RoomsTable />;
  if (tela === 'ao-vivo') return <LiveViewSlot />;
  return <PointsTable />;
}

const DESCRIPTION =
  'Check-in das crianças em todas as salas desta igreja: ao vivo, salas, pontos, crianças, visitantes e configurações.';

export function KidsArea() {
  const { v } = useKidsNav();
  const s = useProto();
  const noMinistry = Object.keys(s.checkinMinistries).length === 0;
  return (
    <WorkspacePage className="space-y-4 pb-28">
      {v === 'B' ? <VariantB /> : v === 'C' ? <VariantC /> : <VariantA />}
      {noMinistry ? (
        <p className="text-muted-foreground text-xs">
          (Protótipo: na igreja real, esta área só aparece no menu depois que um
          ministério liga o check-in.)
        </p>
      ) : null}
      <ProtoBar />
    </WorkspacePage>
  );
}

function Tabs({ withSetup = false }: TabsProps) {
  const section = useKidsTabs();
  const { open } = useChecklist();
  const items = withSetup
    ? [['inicio', 'Configurar Kids'] as const, ...SECTIONS]
    : SECTIONS;
  return (
    <nav aria-label="Áreas do Kids">
      <ul className="flex gap-1 overflow-x-auto border-border border-b pb-px">
        {items.map(([tela, label]) => (
          <li key={tela}>
            <KidsLink
              tela={tela}
              className={cn(
                '-mb-px inline-flex items-center gap-2 whitespace-nowrap border-transparent border-b-2 px-3 py-2 text-muted-foreground text-sm no-underline hover:text-foreground',
                (section === tela ||
                  (section === 'inicio' && tela === 'pontos' && !withSetup)) &&
                  'border-primary text-foreground',
              )}
            >
              {label}
              {tela === 'inicio' && open ? (
                <Badge variant="secondary">{open}</Badge>
              ) : null}
            </KidsLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function VariantA() {
  const { items, open } = useChecklist();
  const { tela } = useKidsNav();
  const home = tela === 'inicio' || tela === 'pontos';
  const [expanded, setExpanded] = useState(false);
  const done = items.length - open;
  return (
    <>
      <WorkspaceIntroPanel
        title="Kids"
        description={DESCRIPTION}
        aside={
          open ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded
                ? 'Mostrar só o que falta'
                : `Configurar Kids: ${done} de ${items.length}`}
            </Button>
          ) : (
            <span className="flex items-center gap-2 text-green-700 text-sm dark:text-green-400">
              <CircleCheck className="size-4" /> Tudo pronto para o check-in
            </span>
          )
        }
      >
        {open && (home || expanded) ? <Checklist compact={!expanded} /> : null}
      </WorkspaceIntroPanel>
      <Tabs />
      <Screen />
    </>
  );
}

function VariantB() {
  const section = useKidsTabs();
  const { open } = useChecklist();
  const menu: (readonly [string, string])[] = [
    ['inicio', 'Configurar Kids'],
    ...SECTIONS,
  ];
  return (
    <>
      <WorkspaceIntroPanel title="Kids" description={DESCRIPTION} />
      <div className="grid gap-4 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav
          aria-label="Áreas do Kids"
          className="md:sticky md:top-4 md:self-start"
        >
          <ul className="space-y-0.5">
            {menu.map(([tela, label]) => (
              <li key={tela}>
                <KidsLink
                  tela={tela}
                  className={cn(
                    'flex min-h-9 items-center justify-between rounded-md px-3 text-muted-foreground text-sm no-underline hover:bg-muted hover:text-foreground',
                    section === tela && 'bg-primary/10 text-foreground',
                  )}
                >
                  {label}
                  {tela === 'inicio' && open ? (
                    <Badge variant="secondary">{open}</Badge>
                  ) : null}
                </KidsLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          {section === 'inicio' ? (
            <section className="surface-panel space-y-3 p-4">
              <div className="workspace-section-header">
                <h2 className="font-semibold text-lg">Configurar Kids</h2>
                <p className="workspace-section-description">
                  O que falta para as famílias fazerem check-in. Nada aqui trava
                  o resto: dá para usar o que já está pronto.
                </p>
              </div>
              <Checklist />
            </section>
          ) : (
            <Screen />
          )}
        </div>
      </div>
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

function VariantC() {
  const s = useProto();
  const { items, open } = useChecklist();
  const { tela } = useKidsNav();
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  if (!open || tela !== 'inicio')
    return (
      <>
        <WorkspaceIntroPanel
          title="Kids"
          description={DESCRIPTION}
          aside={
            open ? (
              <KidsLink tela="inicio">
                Voltar ao passo a passo ({open} faltando)
              </KidsLink>
            ) : null
          }
        />
        <Tabs />
        <Screen />
      </>
    );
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
        description="Quatro passos. Dá para parar e voltar quando quiser; o que já estiver pronto já funciona."
        aside={<KidsLink tela="pontos">Pular para o Kids</KidsLink>}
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
            Um ponto para cada lugar onde as famílias chegam. Depois imprima o
            cartaz com o QR.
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
        {' · '}
        <Link
          to="/app/church-settings"
          className="underline underline-offset-4"
        >
          Cadastro e telão
        </Link>
      </p>
    </>
  );
}
