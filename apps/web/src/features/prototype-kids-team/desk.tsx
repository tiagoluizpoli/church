// PROTOTYPE (wayfinder #1094). Balcão: desk check-in by the Kids team on duty (journeys §2, V8-V10).
// Three variants of the core flow (balcao-inicio → balcao-familia → balcao-feito) plus single screens.
import {
  Ban,
  Check as CheckIcon,
  CircleAlert,
  MapPin,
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
  Row,
  Stamps,
  useGo,
  type VariantKey,
} from './kit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

// ── Fake families linked to this Church ────────────────────────────────────

interface DeskKid {
  name: string;
  age: string;
  room: string;
  n: number;
  care: CareKey[];
  tagNote?: string;
}

const SOUZA = {
  name: 'Família Souza',
  guardians: ['Marcos Souza', 'Júlia Souza'],
  kids: [
    {
      name: 'Ana Souza',
      age: '3 anos',
      room: 'Maternal',
      n: 23,
      care: ['alergia'],
      tagNote: 'Sem amendoim',
    },
    { name: 'Lucas Souza', age: '1 ano', room: 'Berçário', n: 25, care: [] },
  ] as DeskKid[],
};

const EXPECTED = [
  SOUZA,
  {
    name: 'Família Ramos',
    guardians: ['Tiago Ramos', 'Rita Ramos'],
    kids: [
      {
        name: 'Cecília Ramos',
        age: '3 anos',
        room: 'Maternal',
        n: 12,
        care: ['neuro'],
      },
    ] as DeskKid[],
  },
  {
    name: 'Família Lima',
    guardians: ['Paula Lima'],
    kids: [
      { name: 'Bento Lima', age: '4 anos', room: 'Maternal', n: 31, care: [] },
    ] as DeskKid[],
  },
  {
    name: 'Família Prado',
    guardians: ['Laura Prado'],
    kids: [
      {
        name: 'Heitor Prado',
        age: '4 anos',
        room: 'Maternal',
        n: 24,
        care: ['mobilidade'],
      },
      { name: 'Nina Prado', age: '2 anos', room: 'Berçário', n: 26, care: [] },
    ] as DeskKid[],
  },
];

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

/** One big choice per Guardian; the one present makes the Check-in (D18). */
function GuardianChoice({
  names,
  value,
  onChange,
}: {
  names: string[];
  value?: string;
  onChange: (n: string) => void;
}) {
  return (
    <div className="space-y-2">
      {names.map((n) => (
        <button
          key={n}
          type="button"
          aria-pressed={value === n}
          onClick={() => onChange(n)}
          className={cn(
            'radius-control flex min-h-14 w-full items-center gap-3 border px-3 text-left',
            value === n ? 'border-primary bg-primary/8' : 'bg-background',
          )}
        >
          <Initials name={n} />
          <span className="flex-1 font-bold">{n}</span>
          {value === n ? <CheckIcon className="size-5 text-primary" /> : null}
        </button>
      ))}
      <Go to="balcao-responsavel-ausente" variant="ghost">
        O responsável não está aqui
      </Go>
    </div>
  );
}

/** Virtual printer: tags render on screen until the printing module plugs in. */
function VirtualPrinter({ children }: { children: ReactNode }) {
  return (
    <section className="surface-subtle radius-surface space-y-3 p-3">
      <p className="flex items-center gap-2 text-muted-foreground text-xs">
        <Printer aria-hidden className="size-4" /> Impressora virtual · {POINT}
      </p>
      {children}
    </section>
  );
}

function ChildTag({
  kid,
  guardians = SOUZA.guardians,
}: {
  kid: DeskKid;
  guardians?: readonly string[];
}) {
  return (
    <div className="radius-control flex aspect-[5/1] items-center gap-3 border border-neutral-300 bg-white px-4 text-black">
      <span className="font-bold text-2xl tabular-nums">{kid.n}</span>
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
  claim,
}: {
  kids: { name: string; n: number }[];
  claim?: boolean;
}) {
  return (
    <div className="radius-control flex items-center gap-3 border border-neutral-300 bg-white p-3 text-black">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs">Código de retirada</p>
        <p className="font-bold text-3xl tracking-widest">K7M4</p>
        <p className="text-xs">
          {kids.map((k) => `${first(k.name)} · nº ${k.n}`).join('  ·  ')}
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

function Done({
  kids,
  guardian,
  next = 'balcao-inicio',
}: {
  kids: DeskKid[];
  guardian: string;
  next?: string;
}) {
  return (
    <>
      <Heading sub={`Feito por ${guardian}. Já aparece na lista da sala.`}>
        Check-in feito
      </Heading>
      <Panel>
        {kids.map((k) => (
          <Row
            key={k.name}
            lead={<Initials name={k.name} />}
            title={k.name}
            detail={`Levar para a sala ${k.room} · nº ${k.n}`}
          />
        ))}
      </Panel>
      <VirtualPrinter>
        {kids.map((k) => (
          <ChildTag key={k.name} kid={k} />
        ))}
        <GuardianTag kids={kids} />
        <p className="text-muted-foreground text-xs">
          Entregue a etiqueta do responsável a {first(guardian)}. Ela não é
          impressa de novo.
        </p>
      </VirtualPrinter>
      <Go to={next}>Próxima família</Go>
    </>
  );
}

// ── Variant A: one decision per screen ─────────────────────────────────────

function StartA() {
  const go = useGo();
  return (
    <Phone title="Check-in no balcão" back="sala-inicio">
      <PointLine />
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

function FamilyA() {
  const go = useGo();
  const [step, setStep] = useState<'kids' | 'who'>('kids');
  const [kids, setKids] = useState([true, true]);
  const [who, setWho] = useState<string>();
  const count = kids.filter(Boolean).length;
  return step === 'kids' ? (
    <Phone
      title="Família Souza"
      back="balcao-inicio"
      footer={
        <Button disabled={!count} onClick={() => setStep('who')}>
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
        <Button disabled={!who} onClick={() => go('balcao-feito')}>
          Fazer check-in de {count} {count === 1 ? 'criança' : 'crianças'}
        </Button>
      }
    >
      <Heading sub="Passo 2 de 2">Quem está entregando?</Heading>
      <GuardianChoice names={SOUZA.guardians} value={who} onChange={setWho} />
    </Phone>
  );
}

// ── Variant B: one scrolling form, sticky confirm ──────────────────────────

function FormB({ open, done }: { open?: boolean; done?: boolean }) {
  const go = useGo();
  const [kids, setKids] = useState([true, true]);
  const [who, setWho] = useState<string>();
  const count = kids.filter(Boolean).length;
  return (
    <Phone
      title="Check-in no balcão"
      back="sala-inicio"
      footer={
        open ? (
          <Button disabled={!who || !count} onClick={() => go('balcao-feito')}>
            Fazer check-in de {count} {count === 1 ? 'criança' : 'crianças'}
            {who ? ` · ${first(who)}` : ''}
          </Button>
        ) : null
      }
    >
      <PointLine />
      {done ? (
        <Notice>
          <p className="flex items-center gap-2 font-bold">
            <CheckIcon aria-hidden className="size-4 text-primary" /> Família
            Souza: Ana e Lucas entraram
          </p>
          <ChildTag kid={SOUZA.kids[0]} />
          <GuardianTag kids={SOUZA.kids} />
          <p className="text-muted-foreground text-xs">
            Etiquetas na impressora virtual do {POINT}.
          </p>
        </Notice>
      ) : null}
      <SearchBox value={open ? 'souza' : ''} />
      {EXPECTED.slice(0, open ? 1 : 4).map((f) => (
        <Panel key={f.name}>
          <button
            type="button"
            className="w-full text-left"
            onClick={() => go('balcao-familia')}
          >
            <Row
              lead={<Initials name={f.name} />}
              title={f.name}
              detail={`${f.guardians.map(first).join(', ')} · ${f.kids.map((k) => first(k.name)).join(', ')}`}
            />
          </button>
          {open ? (
            <>
              <h2 className="pt-2 font-bold">Crianças</h2>
              {SOUZA.kids.map((k, i) => (
                <KidCheck
                  key={k.name}
                  kid={k}
                  checked={kids[i]}
                  onChange={(v) =>
                    setKids(kids.map((x, j) => (j === i ? v : x)))
                  }
                />
              ))}
              <h2 className="pt-2 font-bold">Quem está entregando?</h2>
              <GuardianChoice
                names={SOUZA.guardians}
                value={who}
                onChange={setWho}
              />
            </>
          ) : null}
        </Panel>
      ))}
      {open ? null : (
        <Go to="balcao-sem-resultado" variant="ghost">
          Não encontrou? Cadastrar visitante
        </Go>
      )}
    </Phone>
  );
}

// ── Variant C: family cards with child chips, guardian in a sheet ──────────

function Chip({
  kid,
  on,
  onToggle,
}: {
  kid: DeskKid;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className={cn(
        'radius-control flex min-h-11 items-center gap-2 border px-3 font-bold',
        on ? 'border-primary bg-primary/12 text-primary' : 'bg-background',
      )}
    >
      {on ? <CheckIcon aria-hidden className="size-4" /> : null}
      {first(kid.name)} <span className="font-normal text-xs">{kid.age}</span>
    </button>
  );
}

function CardsC({ sheet, done }: { sheet?: boolean; done?: boolean }) {
  const go = useGo();
  const [on, setOn] = useState<Record<string, boolean>>(
    sheet || done ? { 'Ana Souza': true, 'Lucas Souza': true } : {},
  );
  const [who, setWho] = useState<string>();
  const picked = (f: (typeof EXPECTED)[number]) =>
    f.kids.filter((k) => on[k.name]).length;
  return (
    <Phone title="Check-in no balcão" back="sala-inicio">
      <PointLine />
      <SearchBox />
      <h2 className="font-bold">Costumam vir neste culto</h2>
      {EXPECTED.map((f, fi) => (
        <Panel key={f.name}>
          <div className="flex items-center justify-between gap-2">
            <p className="font-bold">{f.name}</p>
            {done && fi === 0 ? (
              <Badge variant="secondary">
                <CheckIcon data-icon="inline-start" /> Feito · nº 23, 25
              </Badge>
            ) : (
              <span className="text-muted-foreground text-xs">
                {f.guardians.map(first).join(', ')}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {f.kids.map((k) => (
              <Chip
                key={k.name}
                kid={k}
                on={!!on[k.name]}
                onToggle={() => setOn({ ...on, [k.name]: !on[k.name] })}
              />
            ))}
          </div>
          {picked(f) && !(done && fi === 0) ? (
            <Button onClick={() => go('balcao-familia')}>
              Entrar com {picked(f)} · escolher responsável
            </Button>
          ) : null}
        </Panel>
      ))}
      {done ? (
        <VirtualPrinter>
          {SOUZA.kids.map((k) => (
            <ChildTag key={k.name} kid={k} />
          ))}
          <GuardianTag kids={SOUZA.kids} />
        </VirtualPrinter>
      ) : null}
      <Go to="balcao-sem-resultado" variant="ghost">
        Não encontrou? Cadastrar visitante
      </Go>
      {sheet ? (
        <div className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-[430px]">
          <div className="absolute inset-x-0 bottom-full h-dvh bg-black/40" />
          <div className="radius-sheet relative space-y-3 border-t bg-popover p-4">
            <span className="mx-auto block h-1.5 w-12 rounded-full bg-muted" />
            <Heading sub="Ana e Lucas · Família Souza">
              Quem está entregando?
            </Heading>
            <GuardianChoice
              names={SOUZA.guardians}
              value={who}
              onChange={setWho}
            />
            <Button
              className="w-full"
              disabled={!who}
              onClick={() => go('balcao-feito')}
            >
              Fazer check-in
            </Button>
          </div>
        </div>
      ) : null}
    </Phone>
  );
}

// ── Core screens by variant ────────────────────────────────────────────────

function Start({ v }: { v: VariantKey }) {
  return v === 'A' ? <StartA /> : v === 'B' ? <FormB /> : <CardsC />;
}

function Family({ v }: { v: VariantKey }) {
  return v === 'A' ? (
    <FamilyA />
  ) : v === 'B' ? (
    <FormB open />
  ) : (
    <CardsC sheet />
  );
}

function Finished({ v }: { v: VariantKey }) {
  if (v === 'B') return <FormB done />;
  if (v === 'C') return <CardsC done />;
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <Done kids={SOUZA.kids} guardian="Júlia Souza" />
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
    n: 39,
    care: [],
  };
  return (
    <Phone title="Visitante" back="balcao-inicio">
      <Heading sub="Sônia Alves · sem conta. Não recebe chamada no celular: se precisar, a sala liga para ela.">
        Check-in feito
      </Heading>
      <VirtualPrinter>
        <ChildTag kid={gabi} guardians={['Sônia Alves']} />
        <GuardianTag kids={[gabi]} claim />
        <p className="text-muted-foreground text-xs">
          Mostre o QR da etiqueta à Sônia: com ele ela cria a conta e guarda o
          cadastro da Gabriela.
        </p>
      </VirtualPrinter>
      <Go to="balcao-inicio">Próxima família</Go>
    </Phone>
  );
}

function OtherPoint() {
  const go = useGo();
  const [ana, setAna] = useState(true);
  const [joao, setJoao] = useState(true);
  return (
    <Phone
      title="Família Souza"
      back="balcao-inicio"
      footer={
        <Button onClick={() => go('balcao-feito')}>
          Fazer check-in de 2 crianças
        </Button>
      }
    >
      <Panel>
        <KidCheck kid={SOUZA.kids[0]} checked={ana} onChange={setAna} />
        <KidCheck
          kid={{
            name: 'João Souza',
            age: '7 anos',
            room: 'Exploradores',
            n: 28,
            care: [],
          }}
          checked={joao}
          onChange={setJoao}
        />
      </Panel>
      <Notice tone="warn">
        <p>
          <strong>João</strong> fica na sala Exploradores, do ponto Kids 5-13.
          Pode fazer o check-in aqui: a etiqueta sai neste ponto e a família
          leva o João até lá. Ele aparece como "a caminho" na sala dele.
        </p>
      </Notice>
    </Phone>
  );
}

function Restricted() {
  const go = useGo();
  return (
    <Phone
      title="Família Ramos"
      back="balcao-inicio"
      footer={
        <Button onClick={() => go('balcao-feito')}>
          Fazer check-in de 1 criança
        </Button>
      }
    >
      <Heading>Quais crianças vão entrar?</Heading>
      <Panel>
        <KidCheck
          kid={{
            name: 'Cecília Ramos',
            age: '3 anos',
            room: 'Maternal',
            n: 12,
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
    </Phone>
  );
}

function GuardianAway() {
  return (
    <Phone title="Família Lima" back="balcao-familia">
      <Heading>A Paula não está aqui?</Heading>
      <Notice tone="warn">
        <p>
          O check-in no balcão é feito em nome de um responsável que está
          presente. Quem trouxe o Bento não está na família, então não dá para
          fazer por aqui.
        </p>
      </Notice>
      <Panel>
        <h2 className="font-bold">O que fazer</h2>
        <p>
          A Paula pode fazer o check-in pelo app, de onde estiver. Se não der,
          chame a liderança.
        </p>
      </Panel>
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
          Essa não sai de novo. Se a família perdeu, o código de retirada está
          no app de cada responsável. Sem app, a liderança libera na retirada
          conferindo o documento.
        </p>
      </Notice>
    </Phone>
  );
}

function NoTag() {
  return (
    <Phone title="Check-in no balcão" back="balcao-inicio">
      <Heading sub="O check-in valeu. Só a etiqueta não saiu.">
        Ana e Lucas entraram
      </Heading>
      <Notice tone="warn">
        <p className="flex items-center gap-2 font-bold">
          <CircleAlert aria-hidden className="size-4" /> Etiqueta não saiu no{' '}
          {POINT}
        </p>
        <p>Escreva à mão e cole na criança:</p>
        <ul className="space-y-1 font-bold">
          <li>Ana Souza · nº 23</li>
          <li>Lucas Souza · nº 25</li>
        </ul>
        <p>
          Código de retirada para a família: <strong>K7M4</strong> (também está
          no app deles).
        </p>
      </Notice>
      <p className="text-muted-foreground">
        Na lista da sala elas aparecem como "sem etiqueta" até alguém produzir.
      </p>
      <Button className="w-full">
        <Printer data-icon="inline-start" /> Tentar produzir de novo
      </Button>
      <Go to="balcao-inicio" variant="outline">
        Próxima família
      </Go>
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
  variants: {
    A: 'Passo a passo',
    B: 'Formulário único',
    C: 'Cartões de família',
  },
  screens: [
    ['balcao-inicio', 'Balcão: quem chegou (3 variantes)', Start],
    ['balcao-familia', 'Balcão: crianças e responsável (3 variantes)', Family],
    ['balcao-feito', 'Balcão: check-in feito (3 variantes)', Finished],
    ['balcao-ponto', 'Escolher o ponto do aparelho', PickPoint],
    ['balcao-sem-resultado', 'Busca sem resultado', NoResult],
    ['balcao-visitante', 'Cadastrar visitante', Visitor],
    ['balcao-visitante-feito', 'Visitante: etiquetas', VisitorDone],
    ['balcao-outro-ponto', 'Criança de outro ponto', OtherPoint],
    ['balcao-restrita', 'Criança com restrição', Restricted],
    ['balcao-responsavel-ausente', 'Responsável não está aqui', GuardianAway],
    ['balcao-reimprimir', 'Produzir etiqueta de novo', Reprint],
    ['balcao-sem-etiqueta', 'Etiqueta não saiu', NoTag],
    ['balcao-fora-do-ar', 'App fora do ar', Down],
  ],
};
