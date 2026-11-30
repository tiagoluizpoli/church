// PROTOTYPE (wayfinder #1094). Kids leader screens: live view in three variants (phone and
// desktop), Home card, and the single screens a leader acts from. Fake data, nothing is saved.
import {
  AlertTriangle,
  BellRing,
  ChevronRight,
  Clock,
  Home,
  LayoutGrid,
  ShieldCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  type Area,
  Check,
  Field,
  Go,
  Heading,
  Initials,
  MATERNAL,
  Notice,
  Panel,
  Phone,
  ROOMS,
  Row,
  Stamps,
  useGo,
  type VariantKey,
} from './kit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

// ── Fake live state ────────────────────────────────────────────────────────

const ALERTS = [
  {
    id: 'sem-sala',
    title: 'Lia Rocha está sem sala',
    detail: '5 anos · ponto Kids 0-4 · nenhuma sala aberta serve a idade',
    when: 'há 4 min',
    to: 'lider-sem-sala',
  },
  {
    id: 'chamar',
    title: 'Retirada Kids 0-4 chamou a liderança',
    detail: 'Adulto sem código para Bento Lima · Paula está na porta',
    when: 'há 1 min',
    to: 'lider-liberar',
  },
  {
    id: 'nao-encerrado',
    title: 'Check-in não encerrado do culto das 8h',
    detail: 'Theo Dias · Exploradores · ninguém registrou a retirada',
    when: 'há 1 h',
    to: 'lider-nao-encerrado',
  },
];

const CALLS = MATERNAL.filter((k) => k.call).map((k) => ({
  ...k,
  room: 'Maternal',
  status:
    k.call === 'sem-resposta'
      ? 'Sem resposta há 3 min'
      : k.call === 'indo'
        ? 'Estou indo'
        : 'Chamada há 1 min',
}));

const AWAITING = 4;

function load(r: (typeof ROOMS)[number]) {
  return r.kids / r.capacity;
}

/** Staffing Meter vocabulary, read as room load: over capacity is the loud case. */
function meterFill(r: (typeof ROOMS)[number]) {
  const l = load(r);
  return l > 1
    ? 'bg-meter-danger'
    : l >= 0.85
      ? 'bg-meter-warning'
      : 'bg-meter-success';
}

function RoomLine({ r }: { r: (typeof ROOMS)[number] }) {
  const over = r.kids > r.capacity;
  return (
    <span>
      {r.name} ·{' '}
      <span className={cn(over && 'font-bold text-destructive')}>
        {r.kids}/{r.capacity} crianças
      </span>{' '}
      · {r.volunteers} {r.volunteers === 1 ? 'voluntário' : 'voluntários'}
    </span>
  );
}

function Meter({ r }: { r: (typeof ROOMS)[number] }) {
  return (
    <div className="radius-control h-2.5 overflow-hidden bg-muted">
      <div
        className={cn('h-full', meterFill(r))}
        style={{ width: `${Math.min(load(r), 1) * 100}%` }}
      />
    </div>
  );
}

function AlertRow({ a }: { a: (typeof ALERTS)[number] }) {
  const go = useGo();
  return (
    <button
      type="button"
      onClick={() => go(a.to)}
      className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
    >
      <AlertTriangle
        aria-hidden
        className="size-5 shrink-0 text-amber-700 dark:text-amber-400"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{a.title}</span>
        <span className="block text-muted-foreground text-sm">
          {a.detail} · {a.when}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}

function CallRow({ c }: { c: (typeof CALLS)[number] }) {
  const go = useGo();
  const late = c.call === 'sem-resposta';
  return (
    <button
      type="button"
      onClick={() => go('sala-lista')}
      className="flex min-h-12 w-full items-center gap-3 py-1 text-left"
    >
      <BellRing
        aria-hidden
        className={cn(
          'size-5 shrink-0',
          late ? 'text-destructive' : 'text-muted-foreground',
        )}
      />
      <span className="min-w-0 flex-1 truncate">
        <strong>{c.name.split(' ')[0]}</strong> · {c.n} · {c.room}
      </span>
      <span
        className={cn(
          'shrink-0 text-sm',
          late ? 'font-bold text-destructive' : 'text-muted-foreground',
        )}
      >
        {c.status}
      </span>
    </button>
  );
}

function RoomRow({ r }: { r: (typeof ROOMS)[number] }) {
  const go = useGo();
  return (
    <button
      type="button"
      onClick={() => go('sala-lista')}
      className="flex min-h-12 w-full items-center gap-3 py-1 text-left"
    >
      <span className="min-w-0 flex-1 truncate">
        <RoomLine r={r} />
      </span>
      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Panel className="divide-y">
      <h2 className="pb-1 font-bold text-base">{title}</h2>
      {children}
    </Panel>
  );
}

function AwaitingLine() {
  return (
    <p className="text-muted-foreground">
      {AWAITING} crianças a caminho de um ponto
    </p>
  );
}

// ── Live view: three variants ──────────────────────────────────────────────

/** A: one ordered list, alerts then rooms then calls. */
function LiveList() {
  return (
    <>
      <Section title={`Alertas do Kids (${ALERTS.length})`}>
        {ALERTS.map((a) => (
          <AlertRow key={a.id} a={a} />
        ))}
      </Section>
      <Section title="Salas abertas">
        {ROOMS.map((r) => (
          <RoomRow key={r.name} r={r} />
        ))}
        <div className="pt-2">
          <AwaitingLine />
        </div>
      </Section>
      <Section title="Chamadas abertas">
        {CALLS.map((c) => (
          <CallRow key={c.id} c={c} />
        ))}
      </Section>
      <Go to="lider-escala" variant="outline">
        Mudar a equipe de uma sala
      </Go>
    </>
  );
}

function AlertBand() {
  const go = useGo();
  return (
    <button
      type="button"
      onClick={() => go('lider-alerta')}
      className="radius-surface flex w-full items-center gap-3 border border-amber-600/40 bg-amber-500/8 p-3 text-left"
    >
      <AlertTriangle
        aria-hidden
        className="size-5 shrink-0 text-amber-700 dark:text-amber-400"
      />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">
          {ALERTS.length} alertas pedem a liderança
        </span>
        <span className="block truncate text-sm">{ALERTS[0].title}</span>
      </span>
      <ChevronRight aria-hidden className="size-4" />
    </button>
  );
}

function RoomTile({ r }: { r: (typeof ROOMS)[number] }) {
  const go = useGo();
  const over = r.kids > r.capacity;
  const calls = r.name === 'Maternal' ? CALLS.length : 0;
  return (
    <button
      type="button"
      onClick={() => go('sala-lista')}
      className="surface-panel flex flex-col gap-2 p-4 text-left"
    >
      <span className="font-bold text-base">{r.name}</span>
      <span className="text-muted-foreground text-sm">
        {r.point} · {r.ages}
      </span>
      <span className={cn('font-bold', over && 'text-destructive')}>
        {r.kids}/{r.capacity} crianças
      </span>
      <Meter r={r} />
      <span className="text-sm">
        {r.volunteers} {r.volunteers === 1 ? 'voluntário' : 'voluntários'} ·{' '}
        {Math.round(r.kids / r.volunteers)} por voluntário
      </span>
      {calls ? (
        <Badge variant="destructive">{calls} chamadas abertas</Badge>
      ) : null}
    </button>
  );
}

/** B: rooms as tiles with load against capacity, alerts as a band on top. */
function LiveTiles({ wide }: { wide?: boolean }) {
  return (
    <>
      <AlertBand />
      <div className={cn('grid gap-3', wide ? 'grid-cols-4' : 'grid-cols-2')}>
        {ROOMS.map((r) => (
          <RoomTile key={r.name} r={r} />
        ))}
      </div>
      <AwaitingLine />
      <Go to="lider-escala" variant="outline">
        Mudar a equipe de uma sala
      </Go>
      <Section title="Chamadas abertas">
        {CALLS.map((c) => (
          <CallRow key={c.id} c={c} />
        ))}
      </Section>
    </>
  );
}

/** C: an inbox of things to act on; rooms are secondary. */
function Inbox() {
  const items = [
    ...ALERTS.map((a) => ({ key: a.id, node: <AlertRow a={a} /> })),
    ...CALLS.filter((c) => c.call === 'sem-resposta').map((c) => ({
      key: c.id,
      node: <CallRow c={c} />,
    })),
  ];
  return (
    <Section title={`Para resolver (${items.length})`}>
      {items.map((i) => (
        <div key={i.key}>{i.node}</div>
      ))}
    </Section>
  );
}

function RoomsAside() {
  return (
    <Section title="Salas">
      {ROOMS.map((r) => (
        <RoomRow key={r.name} r={r} />
      ))}
      <div className="space-y-1 pt-2">
        <AwaitingLine />
        <p className="text-muted-foreground">
          {CALLS.length} chamadas abertas, 1 sem resposta
        </p>
      </div>
    </Section>
  );
}

function LiveInbox({ wide }: { wide?: boolean }) {
  if (wide)
    return (
      <div className="grid grid-cols-[2fr_1fr] items-start gap-4">
        <Inbox />
        <RoomsAside />
      </div>
    );
  return (
    <Tabs defaultValue="resolver">
      <TabsList variant="line" className="w-full">
        <TabsTrigger value="resolver">Para resolver</TabsTrigger>
        <TabsTrigger value="salas">Salas</TabsTrigger>
      </TabsList>
      <TabsContent value="resolver" className="pt-3">
        <Inbox />
      </TabsContent>
      <TabsContent value="salas" className="pt-3">
        <RoomsAside />
      </TabsContent>
    </Tabs>
  );
}

function Live({ v, wide }: { v: VariantKey; wide?: boolean }) {
  if (v === 'B') return <LiveTiles wide={wide} />;
  if (v === 'C') return <LiveInbox wide={wide} />;
  return wide ? (
    <div className="grid grid-cols-2 items-start gap-4">
      <Section title={`Alertas do Kids (${ALERTS.length})`}>
        {ALERTS.map((a) => (
          <AlertRow key={a.id} a={a} />
        ))}
      </Section>
      <div className="space-y-4">
        <Section title="Salas abertas">
          {ROOMS.map((r) => (
            <RoomRow key={r.name} r={r} />
          ))}
          <div className="pt-2">
            <AwaitingLine />
          </div>
        </Section>
        <Section title="Chamadas abertas">
          {CALLS.map((c) => (
            <CallRow key={c.id} c={c} />
          ))}
        </Section>
      </div>
    </div>
  ) : (
    <LiveList />
  );
}

function LivePhone({ v }: { v: VariantKey }) {
  return (
    <Phone title="Kids agora" back="lider-inicio">
      <Heading sub="Culto das 10h · atualizado agora">Kids agora</Heading>
      <Live v={v} />
    </Phone>
  );
}

/** Desktop: sidebar strip + top header, page left-aligned full width. */
function LiveDesktop({ v }: { v: VariantKey }) {
  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-16 shrink-0 flex-col items-center gap-2 border-sidebar-border border-r bg-sidebar py-3">
        <span className="radius-icon grid size-9 place-items-center bg-primary/12 font-bold text-primary">
          IS
        </span>
        {[Home, Users, LayoutGrid].map((Icon, i) => (
          <span
            key={Icon.displayName ?? i}
            className={cn(
              'radius-control grid size-10 place-items-center',
              i === 2 && 'bg-primary/11 text-primary',
            )}
          >
            <Icon aria-hidden className="size-5" />
          </span>
        ))}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center border-sidebar-border border-b bg-sidebar px-6 text-muted-foreground text-sm">
          Kids › Agora
        </header>
        <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6 text-sm">
          <Panel>
            <Heading sub="Culto das 10h · 67 crianças em 4 salas · atualizado agora">
              Kids agora
            </Heading>
          </Panel>
          <Live v={v} wide />
        </main>
      </div>
    </div>
  );
}

// ── Single screens ─────────────────────────────────────────────────────────

function LeaderHome() {
  return (
    <Phone>
      <Panel className="border-primary/15 bg-primary/8">
        <h2 className="font-bold text-base">Kids agora</h2>
        <p>
          67 crianças em 4 salas · <strong>{ALERTS.length} alertas</strong> ·
          Maternal acima da capacidade
        </p>
        <Go to="lider-ao-vivo">Abrir Kids agora</Go>
      </Panel>
      <Panel>
        <h2 className="font-bold">Sua escala hoje</h2>
        <Row title="Liderança Kids" detail="Domingo · 9h30 às 12h" />
      </Panel>
    </Phone>
  );
}

function AlertDetail() {
  const [note, setNote] = useState('');
  return (
    <Phone
      title="Alerta"
      back="lider-ao-vivo"
      footer={<Go to="lider-ao-vivo">Resolver alerta</Go>}
    >
      <Heading sub="Retirada Kids 0-4 · há 1 min · Paula Lima na porta">
        Chamaram a liderança para Bento Lima
      </Heading>
      <Notice tone="warn">
        <p>
          O adulto na porta não tem o código de retirada. Vá até a porta antes
          de resolver.
        </p>
      </Notice>
      <Go to="lider-liberar" variant="outline">
        Liberar sem código
      </Go>
      <div className="space-y-1.5">
        <label htmlFor="nota" className="block font-bold">
          O que foi feito
        </label>
        <Textarea
          id="nota"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex.: a mãe achou o código no app"
        />
      </div>
    </Phone>
  );
}

function NoRoom() {
  const open = ROOMS.filter((r) => r.point === 'Kids 0-4');
  return (
    <Phone title="Criança sem sala" back="lider-ao-vivo">
      <Heading sub="5 anos · ficou no ponto Kids 0-4">Lia Rocha</Heading>
      <Notice tone="warn">
        <p>
          Nenhuma sala aberta serve 5 anos neste ponto. A Lia está com a equipe
          da Retirada Kids 0-4.
        </p>
      </Notice>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Levar para uma sala aberta</h2>
        {[...open, ROOMS[2]].map((r) => (
          <Row
            key={r.name}
            title={r.name}
            detail={`${r.point} · ${r.ages} · ${r.kids}/${r.capacity}`}
            action={
              <Button variant="outline" size="touch">
                Mover
              </Button>
            }
          />
        ))}
      </Panel>
      <Go to="lider-ao-vivo" variant="outline">
        Abrir outra sala agora
      </Go>
      <Go to="lider-crianca" variant="ghost">
        Definir a sala da Lia nesta igreja
      </Go>
    </Phone>
  );
}

const REASONS = [
  'Retirado sem registro',
  'Confirmado com o responsável por telefone',
  'Outro',
];

function Unclosed() {
  const [reason, setReason] = useState(REASONS[0]);
  return (
    <Phone
      title="Check-in não encerrado"
      back="lider-ao-vivo"
      footer={<Go to="lider-ao-vivo">Encerrar check-in</Go>}
    >
      <Heading sub="Culto das 8h · Exploradores · check-in feito por Ana Dias às 7h52">
        Theo Dias
      </Heading>
      <p>
        Ninguém registrou a retirada até o fim do horário da equipe (9h45).
        Responsáveis: Ana Dias, Caio Dias.
      </p>
      <Panel>
        <h2 className="font-bold">Por que encerrar</h2>
        <RadioGroup value={reason} onValueChange={(r) => setReason(String(r))}>
          {REASONS.map((r) => (
            // biome-ignore lint/a11y/noLabelWithoutControl: the radio is the control
            <label key={r} className="flex min-h-11 items-center gap-3">
              <RadioGroupItem value={r} /> {r}
            </label>
          ))}
        </RadioGroup>
        <Textarea
          aria-label="Observação"
          placeholder={
            reason === 'Outro'
              ? 'Conte o que aconteceu'
              : 'Observação (opcional)'
          }
        />
      </Panel>
    </Phone>
  );
}

function Release() {
  const [who, setWho] = useState<string>();
  const people = [
    ['Paula Lima', 'Responsável · na família desde 2024'],
    ['Rogério Lima', 'Autorizado até 18h de hoje · conferir documento'],
  ];
  return (
    <Phone
      title="Liberar sem código"
      back="lider-alerta"
      footer={
        <Button size="touch" disabled={!who} className="w-full">
          {who
            ? `Entregar Bento a ${who.split(' ')[0]}`
            : 'Escolha quem retira'}
        </Button>
      }
    >
      <Heading sub="Maternal · 4 anos · número 31">Bento Lima</Heading>
      <p>
        Confira rosto, nome e documento do adulto na porta. Só quem está aqui
        pode retirar.
      </p>
      <Panel className="divide-y">
        {people.map(([name, detail]) => (
          <Row
            key={name}
            lead={<Initials name={name} className="size-14 text-base" />}
            title={name}
            detail={detail}
            action={
              <Button
                variant={who === name ? 'default' : 'outline'}
                size="touch"
                onClick={() => setWho(name)}
              >
                {who === name ? 'Conferido' : 'É esta pessoa'}
              </Button>
            }
          />
        ))}
      </Panel>
      <Field
        label="Documento conferido"
        placeholder="Ex.: RG final 4521"
        hint="Fica no registro da retirada, junto com o seu nome."
      />
      <Field
        label="Por que sem código"
        placeholder="Ex.: celular sem bateria"
      />
      <p className="text-muted-foreground">
        Visitante sem conta? Aparece o nome e o telefone deixados no balcão.
      </p>
    </Phone>
  );
}

function Staffing() {
  const [added, setAdded] = useState(false);
  const team = ['Marta Silva', 'João Pedro', 'Rute Gomes'];
  return (
    <Phone title="Equipe do Maternal" back="lider-ao-vivo">
      <Heading sub="Culto das 10h · 28 crianças · 3 voluntários">
        Maternal
      </Heading>
      <Panel className="divide-y">
        {[...team, ...(added ? ['Lucas Ferreira'] : [])].map((n) => (
          <Row
            key={n}
            lead={<Initials name={n} />}
            title={n}
            detail={
              n === 'Lucas Ferreira' ? 'Adicionado agora por você' : 'Escalado'
            }
            action={
              <Button
                variant="ghost"
                size="icon-touch"
                aria-label={`Tirar ${n}`}
              >
                <UserMinus />
              </Button>
            }
          />
        ))}
      </Panel>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Voluntários do Kids fora da escala</h2>
        {!added ? (
          <Row
            lead={<Initials name="Lucas Ferreira" />}
            title="Lucas Ferreira"
            detail="Está no culto · sem escala hoje"
            action={
              <Button
                variant="outline"
                size="touch"
                onClick={() => setAdded(true)}
              >
                <UserPlus data-icon="inline-start" /> Pôr no Maternal
              </Button>
            }
          />
        ) : null}
        <Row
          lead={<Initials name="Helena Duarte" />}
          title="Helena Duarte"
          detail="Escalada em Exploradores agora"
          action={
            <Button variant="outline" size="touch">
              Mover para cá
            </Button>
          }
        />
      </Panel>
      <p className="text-muted-foreground">
        Alguém que ainda não é voluntário do Kids precisa primeiro de um convite
        para o ministério. Quem você põe aqui vê a lista da sala na hora.
      </p>
      <Go to="lider-ao-vivo" variant="ghost">
        Convidar para o Kids
      </Go>
    </Phone>
  );
}

const DAYS = ['Domingo', 'Quarta'];

function ChildAtChurch() {
  const ana = MATERNAL[0];
  const [restricted, setRestricted] = useState(false);
  return (
    <Phone title="Criança nesta igreja" back="lider-ao-vivo">
      <Heading
        sub={
          <span className="inline-flex items-center gap-2">
            {ana.age} · <Stamps care={ana.care} />
          </span>
        }
      >
        {ana.name}
      </Heading>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Sala fixa</h2>
        <p className="pt-2 text-muted-foreground">
          Sem sala fixa, o app escolhe pela idade.
        </p>
        {DAYS.map((d) => (
          <Row
            key={d}
            title={d}
            detail={
              d === 'Domingo' ? 'Berçário (fica com o irmão)' : 'Pela idade'
            }
            action={
              <Button variant="outline" size="touch">
                Mudar
              </Button>
            }
          />
        ))}
      </Panel>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Quem não pode retirar</h2>
        {ana.guardians.map((g) => (
          <Check
            key={g}
            checked={g === 'Marcos Souza' && restricted}
            onCheckedChange={(c) =>
              g === 'Marcos Souza' && setRestricted(c === true)
            }
            hint={
              g === 'Marcos Souza' && restricted
                ? 'Na porta aparece "não pode retirar a Ana · chame a liderança". O app dele esconde o código.'
                : undefined
            }
          >
            {g}
          </Check>
        ))}
        <Field
          label="Motivo (só a liderança vê)"
          placeholder="Ex.: decisão judicial de 10/2026"
        />
      </Panel>
    </Phone>
  );
}

function AfterService() {
  return (
    <Phone title="Kids agora" back="lider-inicio">
      <Heading sub="Culto das 10h terminou às 11h45">Hora da retirada</Heading>
      <Notice>
        <p className="flex items-center gap-2 font-bold">
          <Clock aria-hidden className="size-4" /> Retirada até 12:30
        </p>
        <p>
          As salas não recebem mais check-in. A equipe da última escala continua
          entregando as crianças até 12:30; depois, quem ficou vira alerta.
        </p>
      </Notice>
      <Section title="Ainda nas salas (9)">
        {ROOMS.map((r, i) => (
          <Row
            key={r.name}
            title={r.name}
            detail={`${[3, 4, 2, 0][i]} crianças para retirar`}
            action={
              [3, 4, 2, 0][i] === 0 ? (
                <ShieldCheck
                  aria-label="Vazia"
                  className="size-5 text-green-700"
                />
              ) : null
            }
          />
        ))}
      </Section>
      <p className="text-muted-foreground">
        Nada encerra o culto à mão: as salas fecham sozinhas.
      </p>
    </Phone>
  );
}

export const LEADER: Area = {
  group: 'Liderança',
  variants: { A: 'Lista', B: 'Salas', C: 'Caixa de alertas' },
  screens: [
    ['lider-ao-vivo', 'Kids agora (3 variantes)', LivePhone],
    [
      'lider-ao-vivo-desktop',
      'Kids agora no computador (3 variantes)',
      LiveDesktop,
      true,
    ],
    ['lider-inicio', 'Início da liderança', LeaderHome],
    ['lider-alerta', 'Alerta: chamaram a liderança', AlertDetail],
    ['lider-sem-sala', 'Criança sem sala', NoRoom],
    ['lider-nao-encerrado', 'Check-in não encerrado', Unclosed],
    ['lider-liberar', 'Liberar sem código', Release],
    ['lider-escala', 'Equipe da sala agora', Staffing],
    ['lider-crianca', 'Sala fixa e restrição', ChildAtChurch],
    ['lider-pos-culto', 'Depois do culto', AfterService],
  ],
};
