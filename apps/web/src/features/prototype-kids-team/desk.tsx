// PROTOTYPE (wayfinder #1094). Balcão: desk check-in by the Kids team on duty (journeys §2, V8-V10),
// as decided on #1094: one decision per screen (balcao-inicio → balcao-familia → balcao-feito).
// Amended 2026-12-01: the point's team also does Retirada here, and holds a Child no open Room fits.
import {
  Ban,
  Check as CheckIcon,
  CircleAlert,
  Hourglass,
  MapPin,
  PackageOpen,
  Printer,
  Search,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  type Area,
  type CareKey,
  Check,
  Field,
  Go,
  Heading,
  Initials,
  Notice,
  Panel,
  Phone,
  Qr,
  ROOMS,
  Row,
  Stamps,
  useGo,
} from './kit';
import { PointPickup } from './room';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// ── Fake families linked to this Church ────────────────────────────────────

interface DeskKid {
  name: string;
  age: string;
  room: string;
  care: CareKey[];
  tagNote?: string;
}

/** One Check-in: one Call number and one Pickup code for all its Children. */
const SOUZA = {
  name: 'Família Souza',
  guardians: ['Marcos Souza', 'Júlia Souza'],
  authorised: 'Rosa Lima',
  n: 23,
  code: 'H7K 4MX',
  kids: [
    {
      name: 'Ana Souza',
      age: '3 anos',
      room: 'Maternal',
      care: ['alergia'],
      tagNote: 'Sem amendoim',
    },
    { name: 'Lucas Souza', age: '1 ano', room: 'Berçário', care: [] },
  ] as DeskKid[],
};

const JOAO: DeskKid = {
  name: 'João Souza',
  age: '7 anos',
  room: 'Exploradores',
  care: [],
};

const POINT = 'Ponto Kids 0-4';
const first = (name: string) => name.split(' ')[0];

// ── Local pieces ───────────────────────────────────────────────────────────

function PointLine() {
  return (
    <p className="flex items-center gap-2 text-muted-foreground">
      <MapPin aria-hidden className="size-4 text-primary" /> Balcão do {POINT}
      <Go to="balcao-ponto" variant="link" className="ml-auto w-auto px-0">
        Trocar
      </Go>
    </p>
  );
}

function SearchBox({ value = '' }: { value?: string }) {
  return (
    <div className="relative">
      <Search
        aria-hidden
        className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        aria-label="Buscar família"
        className="pl-9"
        placeholder="Nome do responsável ou da criança"
        defaultValue={value}
      />
    </div>
  );
}

function KidCheck({
  kid,
  checked,
  onChange,
}: {
  kid: DeskKid;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Check
      checked={checked}
      onCheckedChange={(v) => onChange(v === true)}
      hint={
        <>
          {kid.age} · sala {kid.room} <Stamps care={kid.care} />
        </>
      }
    >
      {kid.name}
    </Check>
  );
}

/** Who is handing the Children over: a Guardian (the maker, D18) or an active Authorised adult. */
function AdultChoice({
  value,
  onChange,
}: {
  value?: string;
  onChange: (n: string) => void;
}) {
  const options: [string, string][] = [
    ...SOUZA.guardians.map((n): [string, string] => [n, 'Responsável']),
    [SOUZA.authorised, 'Autorizada até 31/12 · conferir documento'],
  ];
  return (
    <div className="space-y-2">
      {options.map(([n, detail]) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cn(
            'radius-control flex min-h-14 w-full items-center gap-3 border px-3 py-2 text-left',
            value === n ? 'border-primary bg-primary/8' : 'bg-background',
          )}
        >
          <Initials name={n} />
          <span className="flex-1">
            <span className="block font-bold">{n}</span>
            <span className="block text-muted-foreground text-sm">
              {detail}
            </span>
          </span>
          {value === n ? <CheckIcon className="size-5 text-primary" /> : null}
        </button>
      ))}
      <Go to="balcao-responsavel-ausente" variant="ghost">
        Quem trouxe não está na lista
      </Go>
    </div>
  );
}

/** Virtual printer: shows only tags still to be produced, never a history. */
function VirtualPrinter({ children }: { children: ReactNode }) {
  return (
    <section className="surface-subtle radius-surface space-y-3 p-3">
      <p className="flex items-center gap-2 text-muted-foreground text-xs">
        <Printer aria-hidden className="size-4" /> Impressora virtual · {POINT}{' '}
        · etiquetas a produzir
      </p>
      {children}
      <p className="text-muted-foreground text-xs">
        Cada etiqueta sai daqui quando for produzida.
      </p>
    </section>
  );
}

function ChildTag({
  kid,
  n = SOUZA.n,
  guardians = SOUZA.guardians,
}: {
  kid: DeskKid;
  n?: number;
  guardians?: readonly string[];
}) {
  return (
    <div className="radius-control flex aspect-[5/1] items-center gap-3 border border-neutral-300 bg-white px-4 text-black">
      <span className="font-bold text-2xl tabular-nums">{n}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold text-base">{kid.name}</span>
        <span className="block truncate text-xs">
          {kid.tagNote ?? kid.age} · Resp.: {guardians.map(first).join(', ')}
        </span>
      </span>
      <span className="text-black [&_svg]:text-black">
        <Stamps care={kid.care} />
      </span>
    </div>
  );
}

function GuardianTag({
  kids,
  n = SOUZA.n,
  code = SOUZA.code,
  claim,
}: {
  kids: { name: string }[];
  n?: number;
  code?: string;
  claim?: boolean;
}) {
  return (
    <div className="radius-control flex items-center gap-3 border border-neutral-300 bg-white p-3 text-black">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs">Código de retirada</p>
        <p className="font-bold text-3xl tracking-widest">{code}</p>
        <p className="text-xs">
          nº {n} · {kids.map((k) => first(k.name)).join(', ')}
        </p>
      </div>
      {claim ? (
        <div className="w-24 shrink-0 space-y-1 text-center text-[10px] leading-tight">
          <Qr className="p-1" seed={31} />
          Crie sua conta e guarde o cadastro
        </div>
      ) : null}
    </div>
  );
}

/** Always shown on a done screen, so the code exists on paper even with no printer. */
function CodeToWrite({
  n = SOUZA.n,
  code = SOUZA.code,
  who,
}: {
  n?: number;
  code?: string;
  who: string;
}) {
  return (
    <Panel>
      <p className="text-muted-foreground">
        Se a etiqueta não sair, escreva à mão para {who}:
      </p>
      <div className="flex gap-6">
        <div>
          <p className="text-muted-foreground text-xs">Código de retirada</p>
          <p className="font-bold text-3xl tracking-widest">{code}</p>
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Número</p>
          <p className="font-bold text-3xl tabular-nums">{n}</p>
        </div>
      </div>
    </Panel>
  );
}

function Done({
  kids,
  maker,
  broughtBy,
}: {
  kids: DeskKid[];
  maker: string;
  broughtBy?: string;
}) {
  const handedTo = broughtBy ?? maker;
  return (
    <>
      <Heading
        sub={
          broughtBy
            ? `Trazido por ${broughtBy} (autorizada). Já aparece na lista da sala.`
            : `Feito por ${maker}. Já aparece na lista da sala.`
        }
      >
        Check-in feito · nº {SOUZA.n}
      </Heading>
      <Panel>
        {kids.map((k) => (
          <Row
            key={k.name}
            lead={<Initials name={k.name} />}
            title={k.name}
            detail={`Levar para a sala ${k.room}`}
          />
        ))}
      </Panel>
      <CodeToWrite who={first(handedTo)} />
      <VirtualPrinter>
        {kids.map((k) => (
          <ChildTag key={k.name} kid={k} />
        ))}
        <GuardianTag kids={kids} />
      </VirtualPrinter>
      <p className="text-muted-foreground">
        Entregue a etiqueta do responsável a {first(handedTo)}. Ela não é
        produzida de novo.
      </p>
      <Go to="balcao-inicio">Próxima família</Go>
    </>
  );
}

// ── Core flow: one decision per screen ─────────────────────────────────────

function Start() {
  const go = useGo();
  return (
    <Phone title="Check-in no balcão" back="sala-inicio">
      <PointLine />
      <Go to="balcao-retirada" variant="outline">
        <PackageOpen data-icon="inline-start" /> Retirada: alguém veio buscar
      </Go>
      <Heading>Quem chegou?</Heading>
      <SearchBox value="souza" />
      <Panel>
        <button
          type="button"
          className="w-full text-left"
          onClick={() => go('balcao-familia')}
        >
          <Row
            lead={<Initials name="Família Souza" />}
            title="Família Souza"
            detail="Marcos, Júlia · Ana, Lucas"
          />
        </button>
      </Panel>
      <Go to="balcao-sem-resultado" variant="ghost">
        Não encontrou? Cadastrar visitante
      </Go>
    </Phone>
  );
}

function Family({ preset }: { preset?: string }) {
  const [step, setStep] = useState<'kids' | 'who' | 'done'>(
    preset ? 'who' : 'kids',
  );
  const [kids, setKids] = useState([true, true]);
  const [who, setWho] = useState<string | undefined>(preset);
  const picked = SOUZA.kids.filter((_, i) => kids[i]);
  const authorised = who === SOUZA.authorised;
  if (step === 'done')
    return (
      <Phone title="Check-in no balcão" back="balcao-inicio">
        <Done
          kids={picked}
          maker={who ?? ''}
          broughtBy={authorised ? who : undefined}
        />
      </Phone>
    );
  return step === 'kids' ? (
    <Phone
      title="Família Souza"
      back="balcao-inicio"
      footer={
        <Button disabled={!picked.length} onClick={() => setStep('who')}>
          Continuar
        </Button>
      }
    >
      <Heading sub="Passo 1 de 2">Quais crianças vão entrar?</Heading>
      <Panel>
        {SOUZA.kids.map((k, i) => (
          <KidCheck
            key={k.name}
            kid={k}
            checked={kids[i]}
            onChange={(v) => setKids(kids.map((x, j) => (j === i ? v : x)))}
          />
        ))}
      </Panel>
    </Phone>
  ) : (
    <Phone
      title="Família Souza"
      back="balcao-familia"
      footer={
        <Button disabled={!who} onClick={() => setStep('done')}>
          Fazer check-in de {picked.length}{' '}
          {picked.length === 1 ? 'criança' : 'crianças'}
        </Button>
      }
    >
      <Heading sub="Passo 2 de 2">Quem trouxe?</Heading>
      <AdultChoice value={who} onChange={setWho} />
      {authorised ? (
        <Notice>
          <p>
            A Rosa é autorizada pela família: confira o documento. As chamadas
            vão para todos os responsáveis,{' '}
            {SOUZA.guardians.map(first).join(' e ')}, mesmo quem desligou as
            chamadas.
          </p>
        </Notice>
      ) : null}
    </Phone>
  );
}

function Finished() {
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <Done kids={SOUZA.kids} maker="Júlia Souza" />
    </Phone>
  );
}

// ── Single screens ─────────────────────────────────────────────────────────

function PickPoint() {
  const go = useGo();
  const [p, setP] = useState('Kids 0-4');
  return (
    <Phone
      title="Este aparelho"
      back="balcao-inicio"
      footer={
        <Button onClick={() => go('balcao-inicio')}>Usar este ponto</Button>
      }
    >
      <Heading sub="Escolha uma vez. O aparelho lembra até o fim do culto.">
        Onde fica este balcão?
      </Heading>
      <div className="space-y-2">
        {[
          ['Kids 0-4', 'Salas Berçário e Maternal'],
          ['Kids 5-13', 'Salas Exploradores e Pré-adolescentes'],
        ].map(([name, rooms]) => (
          <button
            key={name}
            type="button"
            aria-pressed={p === name}
            onClick={() => setP(name)}
            className={cn(
              'radius-control flex min-h-16 w-full items-center gap-3 border px-3 text-left',
              p === name ? 'border-primary bg-primary/8' : 'bg-background',
            )}
          >
            <MapPin aria-hidden className="size-5 text-primary" />
            <span className="flex-1">
              <span className="block font-bold">Ponto {name}</span>
              <span className="block text-muted-foreground text-sm">
                {rooms}
              </span>
            </span>
          </button>
        ))}
      </div>
    </Phone>
  );
}

function NoResult() {
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <PointLine />
      <SearchBox value="gabriela" />
      <Panel className="text-center">
        <p className="font-bold">Ninguém com esse nome</p>
        <p className="text-muted-foreground">
          Só aparecem famílias ligadas à Igreja Semente.
        </p>
      </Panel>
      <Notice>
        <p>
          Se a família tem celular, o melhor é criar a conta agora pelo QR do
          ponto: leva 2 minutos e ela já pode ser chamada no culto.
        </p>
      </Notice>
      <Go to="balcao-visitante">
        <UserPlus data-icon="inline-start" /> Cadastrar visitante
      </Go>
    </Phone>
  );
}

function Visitor() {
  const go = useGo();
  return (
    <Phone
      title="Visitante"
      back="balcao-sem-resultado"
      footer={
        <Button onClick={() => go('balcao-visitante-feito')}>
          Fazer check-in
        </Button>
      }
    >
      <Heading sub="Só o essencial. O cadastro some em 30 dias se a família não criar uma conta.">
        Cadastrar visitante
      </Heading>
      <Panel>
        <h2 className="font-bold">Responsável</h2>
        <Field label="Nome" defaultValue="Sônia Alves" />
        <Field
          label="Celular"
          type="tel"
          defaultValue="(11) 98877-1234"
          hint="Para ligar se precisarmos dela durante o culto."
        />
      </Panel>
      <Panel>
        <h2 className="font-bold">Criança</h2>
        <Field label="Nome" defaultValue="Gabriela Alves" />
        <Field label="Data de nascimento" defaultValue="12/03/2023" />
        <p className="text-muted-foreground text-sm">
          Vai para a sala Maternal.
        </p>
      </Panel>
      <Button variant="outline" className="w-full">
        <UserPlus data-icon="inline-start" /> Outra criança
      </Button>
      <p className="text-muted-foreground text-sm">
        Sem foto, alergias ou outros cuidados: isso a família informa quando
        criar a conta.
      </p>
    </Phone>
  );
}

function VisitorDone() {
  const gabi: DeskKid = {
    name: 'Gabriela Alves',
    age: '3 anos',
    room: 'Maternal',
    care: [],
  };
  return (
    <Phone title="Visitante" back="balcao-inicio">
      <Heading sub="Sônia Alves · sem conta. Não recebe chamada no celular: se precisar, a sala liga para ela.">
        Check-in feito · nº 39
      </Heading>
      <CodeToWrite n={39} code="R4T 9KW" who="Sônia" />
      <VirtualPrinter>
        <ChildTag kid={gabi} n={39} guardians={['Sônia Alves']} />
        <GuardianTag kids={[gabi]} n={39} code="R4T 9KW" claim />
      </VirtualPrinter>
      <p className="text-muted-foreground">
        Mostre o QR da etiqueta à Sônia: com ele ela cria a conta e guarda o
        cadastro da Gabriela.
      </p>
      <Go to="balcao-inicio">Próxima família</Go>
    </Phone>
  );
}

function OtherPoint() {
  const [ana, setAna] = useState(true);
  const [joao, setJoao] = useState(true);
  const [done, setDone] = useState(false);
  if (done)
    return (
      <Phone title="Check-in no balcão" back="balcao-inicio">
        <Heading sub="Feito por Marcos Souza.">
          Check-in feito · nº {SOUZA.n}
        </Heading>
        <Panel>
          <Row
            lead={<Initials name="Ana Souza" />}
            title="Ana Souza"
            detail="Levar para a sala Maternal"
          />
          <Row
            lead={<Initials name="João Souza" />}
            title="João Souza · a caminho"
            detail="O Marcos leva até o ponto Kids 5-13"
          />
        </Panel>
        <Notice tone="warn">
          <p>
            A etiqueta do João não sai aqui. No ponto Kids 5-13 a equipe
            escaneia a etiqueta do responsável (ou o código no app) e a etiqueta
            dele sai lá. Se ele não chegar dentro do prazo da igreja, sai do
            check-in e a família é avisada.
          </p>
        </Notice>
        <CodeToWrite who="Marcos" />
        <VirtualPrinter>
          <ChildTag kid={SOUZA.kids[0]} />
          <GuardianTag kids={[SOUZA.kids[0], JOAO]} />
        </VirtualPrinter>
        <Go to="balcao-inicio">Próxima família</Go>
      </Phone>
    );
  return (
    <Phone
      title="Família Souza"
      back="balcao-inicio"
      footer={
        <Button onClick={() => setDone(true)}>
          Fazer check-in de {[ana, joao].filter(Boolean).length} crianças
        </Button>
      }
    >
      <Heading>Quais crianças vão entrar?</Heading>
      <Panel>
        <KidCheck kid={SOUZA.kids[0]} checked={ana} onChange={setAna} />
        <KidCheck kid={JOAO} checked={joao} onChange={setJoao} />
      </Panel>
      <Notice tone="warn">
        <p>
          <strong>João</strong> fica na sala Exploradores, do ponto Kids 5-13.
          Ele entra no check-in como "a caminho" até chegar lá.
        </p>
      </Notice>
    </Phone>
  );
}

function Restricted() {
  return (
    <Phone title="Família Ramos" back="balcao-inicio">
      <Heading>Quais crianças vão entrar?</Heading>
      <Panel>
        <KidCheck
          kid={{
            name: 'Cecília Ramos',
            age: '3 anos',
            room: 'Maternal',
            care: ['neuro'],
          }}
          checked
          onChange={() => {}}
        />
        <div className="flex min-h-11 items-start gap-3 opacity-80">
          <Ban aria-hidden className="mt-1 size-5 text-destructive" />
          <span>
            <span className="block">Otto Ramos</span>
            <span className="block text-destructive text-sm">
              Não pode entrar por aqui. Fale com a liderança do Kids.
            </span>
          </span>
        </div>
      </Panel>
      <Button variant="outline" className="w-full">
        Chamar liderança
      </Button>
      <Go to="balcao-feito">Fazer check-in de 1 criança</Go>
    </Phone>
  );
}

function AdultNotListed() {
  return (
    <Phone title="Família Souza" back="balcao-familia">
      <Heading>Quem trouxe não está na lista</Heading>
      <Notice tone="warn">
        <p>
          O check-in no balcão é feito por um responsável ou por um adulto que a
          família autorizou. Quem não é nenhum dos dois não faz check-in aqui.
        </p>
      </Notice>
      <p className="text-muted-foreground">
        A família pode autorizar essa pessoa pelo app. Enquanto isso, chame a
        liderança.
      </p>
      <Button variant="outline" className="w-full">
        Chamar liderança
      </Button>
    </Phone>
  );
}

function Reprint() {
  return (
    <Phone title="Ana Souza" back="sala-lista">
      <Heading sub="Sai igual à primeira, no ponto onde você está.">
        Produzir etiqueta de novo
      </Heading>
      <VirtualPrinter>
        <ChildTag kid={SOUZA.kids[0]} />
      </VirtualPrinter>
      <Button className="w-full">
        <Printer data-icon="inline-start" /> Produzir etiqueta da Ana
      </Button>
      <Notice>
        <p className="font-bold">E a etiqueta do responsável?</p>
        <p>
          Essa não sai de novo depois de produzida. Duas etiquetas com o mesmo
          código seriam duas chaves soltas para a mesma criança. Se a família
          perdeu, o código está no app de cada responsável; sem app, a liderança
          libera na retirada conferindo o documento.
        </p>
      </Notice>
    </Phone>
  );
}

function NoTag() {
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <Heading sub="O check-in valeu. Só as etiquetas não saíram.">
        Ana e Lucas entraram · nº {SOUZA.n}
      </Heading>
      <Notice tone="warn">
        <p className="flex items-center gap-2 font-bold">
          <CircleAlert aria-hidden className="size-4" /> Etiquetas ainda a
          produzir no {POINT}
        </p>
        <p>Escreva à mão e cole em cada criança:</p>
        <ul className="space-y-1 font-bold">
          <li>Ana Souza · nº {SOUZA.n}</li>
          <li>Lucas Souza · nº {SOUZA.n}</li>
        </ul>
      </Notice>
      <CodeToWrite who="Júlia" />
      <p className="text-muted-foreground">
        Na lista da sala elas aparecem como "sem etiqueta" até alguém produzir.
      </p>
      <Button className="w-full">
        <Printer data-icon="inline-start" /> Tentar produzir de novo
      </Button>
      <p className="text-muted-foreground text-sm">
        Sai só o que ainda não foi produzido. A etiqueta do responsável entra
        apenas se nunca saiu.
      </p>
      <Go to="balcao-inicio" variant="outline">
        Próxima família
      </Go>
    </Phone>
  );
}

/** No open Room fits her age: she waits at the point while the team decides. */
export function NoRoom() {
  const [room, setRoom] = useState('');
  const [outcome, setOutcome] = useState<'aceita' | 'recusada'>();
  const open = ROOMS.filter((r) => r.point === 'Kids 0-4');
  if (outcome)
    return (
      <Phone title="Check-in no balcão" back="balcao-inicio">
        {outcome === 'aceita' ? (
          <Notice>
            <p className="flex items-center gap-2 font-bold">
              <CheckIcon aria-hidden className="size-4" /> Lia entrou no {room}{' '}
              · nº 47
            </p>
            <p>Leve a Lia até a sala. A etiqueta saiu aqui no balcão.</p>
          </Notice>
        ) : (
          <Notice tone="warn">
            <p className="font-bold">A Lia não entra hoje</p>
            <p>
              Avise a Fernanda com calma: hoje não há sala aberta para a idade
              da Lia. Nenhum check-in foi feito.
            </p>
          </Notice>
        )}
        <Go to="balcao-inicio">Próxima família</Go>
      </Phone>
    );
  return (
    <Phone
      title="Check-in no balcão"
      back="balcao-inicio"
      footer={
        <>
          <Button disabled={!room} onClick={() => setOutcome('aceita')}>
            {room ? `Aceitar a Lia no ${room}` : 'Escolha a sala para aceitar'}
          </Button>
          <Button variant="ghost" onClick={() => setOutcome('recusada')}>
            Não receber hoje e avisar a Fernanda
          </Button>
        </>
      }
    >
      <PointLine />
      <Notice tone="warn">
        <p className="flex items-center gap-2 font-bold">
          <Hourglass aria-hidden className="size-4" /> Lia Rocha, 5 anos:
          nenhuma sala aberta para a idade dela
        </p>
        <p>
          Ela espera aqui no balcão com a Fernanda (mãe) até a equipe decidir.
          Ainda não entrou em nenhuma sala.
        </p>
      </Notice>
      <Heading sub="Escolha qualquer sala deste ponto, ou não receba a Lia hoje.">
        Em qual sala ela fica?
      </Heading>
      <div className="space-y-2" role="radiogroup" aria-label="Salas abertas">
        {open.map((r) => (
          // biome-ignore lint/a11y/useSemanticElements: prototype radio card
          <button
            key={r.name}
            type="button"
            role="radio"
            aria-checked={room === r.name}
            onClick={() => setRoom(r.name)}
            className={cn(
              'radius-control flex min-h-14 w-full items-center gap-3 border px-3 text-left',
              room === r.name ? 'border-primary bg-primary/8' : 'bg-background',
            )}
          >
            <span className="flex-1">
              <span className="block font-bold">{r.name}</span>
              <span className="block text-muted-foreground text-sm">
                {r.ages} · {r.kids} de {r.capacity} lugares · {r.volunteers}{' '}
                voluntários
              </span>
            </span>
            {room === r.name ? (
              <CheckIcon className="size-5 text-primary" />
            ) : null}
          </button>
        ))}
      </div>
    </Phone>
  );
}

function Down() {
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <Panel className="space-y-3 text-center">
        <WifiOff aria-hidden className="mx-auto size-8 text-muted-foreground" />
        <Heading>Sem conexão com o app</Heading>
        <p className="text-muted-foreground">
          Não dá para fazer check-in agora. Os pais que já fizeram continuam com
          o código de retirada no celular, mesmo sem internet.
        </p>
      </Panel>
      <Panel>
        <h2 className="font-bold">Enquanto isso, no papel</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>Anote nome da criança, responsável e celular.</li>
          <li>
            Escreva na etiqueta o nome e um número, e dê o mesmo número ao
            responsável.
          </li>
          <li>Na retirada, confira o número e o rosto.</li>
        </ol>
        <p className="text-muted-foreground text-sm">
          Quando o app voltar, não precisa passar nada para o sistema.
        </p>
      </Panel>
      <Button variant="outline" className="w-full">
        Tentar de novo
      </Button>
    </Phone>
  );
}

export const DESK: Area = {
  group: 'Balcão',
  screens: [
    ['balcao-inicio', 'Balcão: quem chegou', Start],
    ['balcao-familia', 'Balcão: crianças e quem trouxe', () => <Family />],
    [
      'balcao-autorizado',
      'Balcão: trazido por autorizada',
      () => <Family preset={SOUZA.authorised} />,
    ],
    ['balcao-feito', 'Balcão: check-in feito', Finished],
    ['balcao-retirada', 'Balcão: retirada no ponto', PointPickup],
    ['balcao-sem-sala', 'Criança sem sala aberta: equipe decide', NoRoom],
    ['balcao-ponto', 'Escolher o ponto do aparelho', PickPoint],
    ['balcao-sem-resultado', 'Busca sem resultado', NoResult],
    ['balcao-visitante', 'Cadastrar visitante', Visitor],
    ['balcao-visitante-feito', 'Visitante: etiquetas', VisitorDone],
    ['balcao-outro-ponto', 'Criança de outro ponto (a caminho)', OtherPoint],
    ['balcao-restrita', 'Criança com restrição', Restricted],
    [
      'balcao-responsavel-ausente',
      'Quem trouxe não está na lista',
      AdultNotListed,
    ],
    ['balcao-reimprimir', 'Produzir etiqueta de novo', Reprint],
    ['balcao-sem-etiqueta', 'Etiqueta não saiu', NoTag],
    ['balcao-fora-do-ar', 'App fora do ar', Down],
  ],
};
