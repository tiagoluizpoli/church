// PROTOTYPE (wayfinder #1094). Kids leader screens as decided: live view as one list (phone and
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
} from './kit';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

// ── Fake live state ────────────────────────────────────────────────────────

const ALERTS = [
  {
    id: 'fora-da-faixa',
    title: 'Lia Rocha está fora da faixa no Maternal',
    detail:
      '5 anos · nenhuma sala aberta serve a idade · ficou na 1ª sala do ponto',
    when: 'há 4 min',
    to: 'lider-fora-da-faixa',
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

// ── Live view: one ordered list, alerts then rooms then calls ─────────────────

/** Calls stay with the Room (V13): shown here as information, never as leader alerts. */
function CallsSection() {
  return (
    <Section title="Chamadas abertas · a sala acompanha">
      {CALLS.map((c) => (
        <CallRow key={c.id} c={c} />
      ))}
    </Section>
  );
}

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
      <CallsSection />
      <Go to="lider-escala" variant="outline">
        Mudar a equipe de uma sala
      </Go>
    </>
  );
}

function Live({ wide }: { wide?: boolean }) {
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
        <CallsSection />
        <Go to="lider-escala" variant="outline">
          Mudar a equipe de uma sala
        </Go>
      </div>
    </div>
  ) : (
    <LiveList />
  );
}

function LivePhone() {
  return (
    <Phone title="Kids agora" back="lider-inicio">
      <Heading sub="Culto das 10h · atualizado agora">Kids agora</Heading>
      <Live />
    </Phone>
  );
}

/** Desktop: sidebar strip + top header, page left-aligned full width. */
function LiveDesktop() {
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
          <Live wide />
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

function OutOfRange() {
  const go = useGo();
  const others = ROOMS.filter((r) => r.name !== 'Maternal');
  return (
    <Phone title="Criança fora da faixa" back="lider-ao-vivo">
      <Heading sub="5 anos · check-in no ponto Kids 0-4 · está no Maternal (3-4 anos)">
        Lia Rocha
      </Heading>
      <Notice tone="warn">
        <p>
          Nenhuma sala aberta serve 5 anos neste ponto, então a Lia entrou na
          primeira sala do ponto e já está na lista do Maternal. Mova para outra
          sala ou deixe onde está.
        </p>
      </Notice>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Mover para outra sala</h2>
        {others.map((r) => (
          <Row
            key={r.name}
            title={r.name}
            detail={`${r.point} · ${r.ages} · ${r.kids}/${r.capacity}`}
            action={
              <Button
                variant="outline"
                size="touch"
                onClick={() => go('lider-ao-vivo')}
              >
                Mover
              </Button>
            }
          />
        ))}
      </Panel>
      <Go to="lider-ao-vivo" variant="outline">
        Deixar no Maternal
      </Go>
      <p className="text-muted-foreground">
        As duas opções resolvem o alerta. Quem precisa sempre de outra sala
        ganha uma sala fixa na página da criança.
      </p>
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
        Ninguém registrou a retirada até o fim do tempo de encerramento do Kids
        (9h45). Responsáveis: Ana Dias, Caio Dias.
      </p>
      <Notice>
        <p>
          Se não for encerrado, o próximo check-in do Theo encerra este como
          "sem registro de retirada". O alerta fica no histórico.
        </p>
      </Notice>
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
    ['Paula Lima', 'Responsável · (11) 98765-1122'],
    ['Rogério Lima', 'Autorizado até 31/12 · conferir documento'],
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
      <Check hint="O número do documento não é guardado.">
        Documento conferido
      </Check>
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
            detail="Sem escala hoje"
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
        O app não sabe quem está no culto: ponha quem você encontrou ou chamou.
        A pessoa recebe o aviso de escala de sempre e vê a lista da sala na
        hora. Quem ainda não é voluntário do Kids precisa antes de um convite
        para o ministério.
      </p>
      <Go to="lider-ao-vivo" variant="ghost">
        Convidar para o Kids
      </Go>
    </Phone>
  );
}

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
        <Row
          title="Berçário"
          detail="Fica com o irmão · vale em todo culto nesta igreja"
          action={
            <Button variant="outline" size="touch">
              Mudar
            </Button>
          }
        />
        <p className="pt-2 text-muted-foreground">
          Sem sala fixa, o app escolhe pela idade.
        </p>
      </Panel>
      <Panel className="divide-y">
        <h2 className="pb-1 font-bold">Responsável que não pode retirar</h2>
        {ana.guardians.map((g) => (
          <Check
            key={g}
            checked={g === 'Marcos Souza' && restricted}
            onCheckedChange={(c) =>
              g === 'Marcos Souza' && setRestricted(c === true)
            }
            hint={
              g === 'Marcos Souza' && restricted
                ? 'Na porta aparece "não pode retirar a Ana · chame a liderança". Aqui, ele não recebe o código, chamadas nem avisos da Ana e não pode autorizar ninguém a retirá-la.'
                : undefined
            }
          >
            {g}
          </Check>
        ))}
        <Field
          label="Motivo (visível só para a liderança do Kids)"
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
          entregando as crianças até 12:30; depois, cada check-in ainda aberto
          vira alerta para a liderança encerrar com um motivo.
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
  screens: [
    ['lider-ao-vivo', 'Kids agora', LivePhone],
    ['lider-ao-vivo-desktop', 'Kids agora no computador', LiveDesktop, true],
    ['lider-inicio', 'Início da liderança', LeaderHome],
    ['lider-alerta', 'Alerta: chamaram a liderança', AlertDetail],
    ['lider-fora-da-faixa', 'Criança fora da faixa', OutOfRange],
    ['lider-nao-encerrado', 'Check-in não encerrado', Unclosed],
    ['lider-liberar', 'Liberar sem código', Release],
    ['lider-escala', 'Equipe da sala agora', Staffing],
    ['lider-crianca', 'Sala fixa e restrição', ChildAtChurch],
    ['lider-pos-culto', 'Depois do culto', AfterService],
  ],
};
