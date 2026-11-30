// PROTOTYPE (wayfinder #1094). Room and door: the room's people on a service day.
// Three variants of the Room hub (Home card, Lista da sala, Retirada); single screens for the rest.
import {
  BellRing,
  Check as CheckIcon,
  ChevronRight,
  MapPin,
  MonitorUp,
  Phone as PhoneIcon,
  QrCode,
  ScanLine,
  ShieldAlert,
  TagIcon,
  UserCheck,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import {
  type Area,
  Go,
  Heading,
  Initials,
  type Kid,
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
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

const ana = MATERNAL[0];
const present = MATERNAL.filter((k) => !k.awaiting);
const awaiting = MATERNAL.filter((k) => k.awaiting);
const calls = MATERNAL.filter((k) => k.call);

// ── Shared bits ────────────────────────────────────────────────────────────

const CALL_LABEL: Record<NonNullable<Kid['call']>, string> = {
  aberta: 'Chamada enviada',
  indo: 'Responsável vindo',
  'nao-pode': 'Não pode vir',
  'sem-resposta': 'Sem resposta',
};

function CallChip({ kid }: { kid: Kid }) {
  if (!kid.call) return null;
  return (
    <Badge
      variant={
        kid.call === 'sem-resposta'
          ? 'destructive'
          : kid.call === 'indo'
            ? 'secondary'
            : 'outline'
      }
      className={cn(
        kid.call === 'nao-pode' &&
          'border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
      )}
    >
      <BellRing data-icon="inline-start" /> {CALL_LABEL[kid.call]}
    </Badge>
  );
}

function NoTag() {
  return (
    <Badge
      variant="outline"
      className="border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
    >
      <TagIcon data-icon="inline-start" /> sem etiqueta
    </Badge>
  );
}

/** "nº 23 · stamps": the facts every row carries. */
function Facts({ kid }: { kid: Kid }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
      <span>{kid.age}</span>
      <span aria-hidden>·</span>
      <span>
        nº <strong className="text-foreground tabular-nums">{kid.n}</strong>
      </span>
      {kid.care.length ? <Stamps care={kid.care} /> : null}
      {kid.visitor ? <span>visitante</span> : null}
    </span>
  );
}

function KidRow({ kid }: { kid: Kid }) {
  const go = useGo();
  return (
    <button
      type="button"
      onClick={() => go('crianca')}
      className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
    >
      <Initials name={kid.name} />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{kid.name}</span>
        <Facts kid={kid} />
      </span>
      <span className="flex flex-col items-end gap-1">
        <CallChip kid={kid} />
        {kid.noTag ? <NoTag /> : null}
      </span>
      <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
    </button>
  );
}

function AwaitingRow({ kid }: { kid: Kid }) {
  return (
    <div className="flex min-h-11 items-center gap-3 text-muted-foreground">
      <Initials name={kid.name} className="opacity-60" />
      <p className="min-w-0 flex-1">
        <span className="font-bold text-foreground">{kid.name}</span> · a
        caminho, ainda com o responsável
      </p>
    </div>
  );
}

function RoomList() {
  return (
    <div className="divide-y">
      {present.map((k) => (
        <KidRow key={k.id} kid={k} />
      ))}
      {awaiting.map((k) => (
        <AwaitingRow key={k.id} kid={k} />
      ))}
    </div>
  );
}

/** Scan or type the Pickup code (or the Guardian tag). */
function CodeBar({ compact }: { compact?: boolean }) {
  const go = useGo();
  return (
    <div className="flex gap-2">
      <Input
        aria-label="Código de retirada"
        placeholder={compact ? 'Código' : 'Digite o código de retirada'}
        inputMode="numeric"
        className="min-w-0 flex-1"
      />
      <Button onClick={() => go('retirada-lista')}>
        <ScanLine data-icon="inline-start" /> Escanear
      </Button>
    </div>
  );
}

/** A Child no Room fits: stays at the point, heads its Retirada (V14). */
function NoRoom() {
  return (
    <Notice tone="warn">
      <Row
        lead={<Initials name="Lucas Pereira" />}
        title="Lucas Pereira · sem sala"
        detail="5 anos · fica no ponto até a liderança escolher a sala"
      />
    </Notice>
  );
}

function RoomCard({ onlyOpen }: { onlyOpen?: boolean }) {
  return (
    <Panel>
      <h2 className="font-bold text-base">
        Você está no Maternal · {present.length} crianças
      </h2>
      <p className="text-muted-foreground">
        Ponto Kids 0-4 · {awaiting.length} a caminho · culto das 10h
      </p>
      {onlyOpen ? (
        <Go to="sala-lista">Abrir a sala</Go>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Go to="sala-lista">Lista da sala</Go>
          <Go to="retirada" variant="outline">
            Retirada
          </Go>
        </div>
      )}
    </Panel>
  );
}

// ── A · Abas ───────────────────────────────────────────────────────────────

function HubTabs({ tab }: { tab: 'lista' | 'retirada' }) {
  return (
    <Phone title="Maternal" back="sala-inicio">
      <Tabs defaultValue={tab}>
        <TabsList className="h-11! w-full">
          <TabsTrigger value="lista">Lista ({present.length})</TabsTrigger>
          <TabsTrigger value="retirada">Retirada</TabsTrigger>
          <TabsTrigger value="chamadas">Chamadas ({calls.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="lista">
          <RoomList />
        </TabsContent>
        <TabsContent value="retirada" className="space-y-4 pt-2">
          <CodeBar />
          <NoRoom />
          <p className="text-muted-foreground">
            Retirada do ponto Kids 0-4: vale para o Berçário e o Maternal.
          </p>
        </TabsContent>
        <TabsContent value="chamadas" className="divide-y">
          {calls.map((k) => (
            <KidRow key={k.id} kid={k} />
          ))}
        </TabsContent>
      </Tabs>
    </Phone>
  );
}

// ── B · Porta primeiro ─────────────────────────────────────────────────────

function DoorFirst() {
  return (
    <Phone
      title="Maternal · ponto Kids 0-4"
      back="sala-inicio"
      footer={
        <>
          <CodeBar compact />
          <p className="text-muted-foreground text-xs">
            Retirada do ponto Kids 0-4 (Berçário e Maternal)
          </p>
        </>
      }
    >
      <NoRoom />
      <div className="flex items-baseline justify-between">
        <h2 className="font-bold text-base">
          {present.length} na sala · {awaiting.length} a caminho
        </h2>
        <span className="text-muted-foreground text-xs">
          {calls.length} chamadas
        </span>
      </div>
      <RoomList />
    </Phone>
  );
}

// ── C · Rostos ─────────────────────────────────────────────────────────────

function FaceCard({ kid }: { kid: Kid }) {
  const go = useGo();
  return (
    <button
      type="button"
      onClick={() => go('crianca')}
      className={cn(
        'surface-subtle flex flex-col items-center gap-2 p-3 text-center',
        kid.awaiting && 'opacity-60',
      )}
    >
      <Initials name={kid.name} className="size-20 text-2xl" />
      <span className="font-bold leading-tight">{kid.name}</span>
      {kid.awaiting ? (
        <span className="text-muted-foreground text-xs">a caminho</span>
      ) : (
        <Facts kid={kid} />
      )}
      <CallChip kid={kid} />
      {kid.noTag ? <NoTag /> : null}
    </button>
  );
}

function Faces({ sheet }: { sheet?: boolean }) {
  const [open, setOpen] = useState(!!sheet);
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <Phone
        title="Maternal"
        back="sala-inicio"
        footer={
          <Button className="h-14 text-base" onClick={() => setOpen(true)}>
            <QrCode data-icon="inline-start" /> Retirada
          </Button>
        }
      >
        <p className="text-muted-foreground">
          {present.length} na sala · {awaiting.length} a caminho ·{' '}
          {calls.length} chamadas
        </p>
        <div className="grid grid-cols-2 gap-3">
          {MATERNAL.map((k) => (
            <FaceCard key={k.id} kid={k} />
          ))}
        </div>
      </Phone>
      {open ? (
        <div className="absolute inset-0 flex flex-col justify-end bg-black/40">
          <button
            type="button"
            aria-label="Fechar"
            className="flex-1"
            onClick={() => setOpen(false)}
          />
          <section
            aria-label="Retirada"
            className="radius-surface space-y-4 rounded-b-none bg-popover p-4 pb-6"
          >
            <div className="mx-auto h-1.5 w-12 rounded-full bg-muted" />
            <Heading sub="Ponto Kids 0-4 · Berçário e Maternal">
              Retirada
            </Heading>
            <CodeBar />
            <NoRoom />
          </section>
        </div>
      ) : null}
    </div>
  );
}

// ── Core screens per variant ───────────────────────────────────────────────

function HomeRoom({ v }: { v: VariantKey }) {
  return (
    <Phone>
      <RoomCard onlyOpen={v === 'B'} />
      <Panel>
        <h2 className="font-bold">Suas próximas escalas</h2>
        <p className="text-muted-foreground">Domingo, 14 dez · Maternal</p>
      </Panel>
    </Phone>
  );
}

function RoomListScreen({ v }: { v: VariantKey }) {
  if (v === 'A') return <HubTabs tab="lista" />;
  if (v === 'B') return <DoorFirst />;
  return <Faces />;
}

function PickupScreen({ v }: { v: VariantKey }) {
  if (v === 'A') return <HubTabs tab="retirada" />;
  if (v === 'B') return <DoorFirst />;
  return <Faces sheet />;
}

// ── Single screens ─────────────────────────────────────────────────────────

function HomeDesk() {
  return (
    <Phone>
      <Panel>
        <h2 className="font-bold text-base">
          Você está na Recepção Kids · ponto Kids 0-4
        </h2>
        <p className="text-muted-foreground">
          37 crianças no ponto · culto das 10h
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Go to="balcao-inicio">Check-in no balcão</Go>
          <Go to="retirada" variant="outline">
            Retirada
          </Go>
        </div>
      </Panel>
    </Phone>
  );
}

function ChildDetail() {
  return (
    <Phone
      title={ana.name}
      back="sala-lista"
      footer={
        <>
          <Go to="chamar">
            <BellRing data-icon="inline-start" /> Chamar responsável
          </Go>
          <div className="grid grid-cols-2 gap-2">
            <Go to="mudar-sala" variant="outline">
              Mudar de sala
            </Go>
            <Go to="etiqueta-de-novo" variant="outline">
              Etiqueta de novo
            </Go>
          </div>
        </>
      }
    >
      <div className="flex items-center gap-4">
        <Initials name={ana.name} className="size-24 text-3xl" />
        <div className="space-y-1">
          <p className="font-bold text-xl">{ana.name}</p>
          <p className="text-muted-foreground">
            {ana.age} · nº <strong className="text-foreground">{ana.n}</strong>
          </p>
          <CallChip kid={ana} />
        </div>
      </div>
      <Panel>
        <h2 className="font-bold">Cuidados</h2>
        <Row
          lead={<Stamps care={ana.care} />}
          title="Alergia a amendoim"
          detail="Não oferecer lanche com amendoim. Sem reação grave até hoje."
        />
        <p>
          <span className="text-muted-foreground">Na etiqueta:</span>{' '}
          {ana.tagNote}
        </p>
      </Panel>
      <Panel>
        <h2 className="font-bold">Responsáveis</h2>
        {ana.guardians.map((g) => (
          <Row
            key={g}
            lead={<Initials name={g} className="size-12" />}
            title={g}
            detail={g === 'Marcos Souza' ? 'Fez o check-in' : 'Responsável'}
          />
        ))}
        <p className="text-muted-foreground text-xs">
          O telefone aparece se a chamada ficar sem resposta.
        </p>
      </Panel>
    </Phone>
  );
}

function Reprint() {
  return (
    <Phone title="Etiqueta da Ana" back="crianca">
      <Notice>
        <p className="font-bold">Etiqueta da criança enviada de novo</p>
        <p>
          Sai no ponto Kids 0-4, igual à primeira. A etiqueta do responsável
          nunca sai de novo.
        </p>
      </Notice>
      <Go to="crianca" variant="outline">
        Voltar para a Ana
      </Go>
    </Phone>
  );
}

function Move() {
  const [room, setRoom] = useState('');
  const open = ROOMS.filter((r) => r.name !== 'Maternal');
  return (
    <Phone
      title="Mudar a Ana de sala"
      back="crianca"
      footer={<Go to="mudar-sala-feito">Mudar para {room || '…'}</Go>}
    >
      <Heading sub="Leve a Ana até a nova sala. Os responsáveis recebem um aviso com o novo lugar.">
        Para qual sala?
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
              'radius-surface flex min-h-14 w-full items-center gap-3 border p-3 text-left',
              room === r.name && 'border-primary bg-primary/8',
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{r.name}</span>
              <span className="text-muted-foreground">
                {r.ages} · ponto {r.point} · {r.kids}/{r.capacity} crianças
              </span>
            </span>
            {r.kids > r.capacity ? (
              <Badge variant="outline">acima da capacidade</Badge>
            ) : null}
          </button>
        ))}
      </div>
    </Phone>
  );
}

function MoveDone() {
  return (
    <Phone title="Sala mudada" back="sala-lista">
      <Notice>
        <p className="font-bold">A Ana agora está no Berçário</p>
        <p>
          Os responsáveis foram avisados: buscar no ponto Kids 0-4 · sala
          Berçário.
        </p>
      </Notice>
    </Phone>
  );
}

const REASONS = [
  'Está chorando e não acalma',
  'Precisa trocar fralda ou roupa',
  'Machucou-se',
  'Não está bem',
  'Outro motivo',
];

function CallReason() {
  const [reason, setReason] = useState(REASONS[0]);
  return (
    <Phone
      title="Chamar responsável"
      back="crianca"
      footer={
        <Go to="chamada-aguardando">
          <BellRing data-icon="inline-start" /> Chamar os responsáveis da Ana
        </Go>
      }
    >
      <Heading sub="Marcos e Júlia recebem no celular. Quem fez o check-in é sempre chamado.">
        Por que chamar?
      </Heading>
      <div className="space-y-2" role="radiogroup" aria-label="Motivo">
        {REASONS.map((r) => (
          // biome-ignore lint/a11y/useSemanticElements: prototype radio card
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={cn(
              'radius-surface flex min-h-12 w-full items-center border px-3 text-left',
              reason === r && 'border-primary bg-primary/8 font-bold',
            )}
          >
            {r}
          </button>
        ))}
      </div>
    </Phone>
  );
}

type CallState =
  | 'aguardando'
  | 'indo'
  | 'nao-pode'
  | 'sem-resposta'
  | 'tela-enviada'
  | 'tela-ninguem';

function GuardianLine({
  name,
  status,
  phone,
}: {
  name: string;
  status: string;
  phone?: string;
}) {
  return (
    <Row
      lead={<Initials name={name} />}
      title={name}
      detail={status}
      action={
        phone ? (
          <a
            href={`tel:${phone.replace(/\D/g, '')}`}
            className={buttonVariants({ variant: 'outline', size: 'touch' })}
          >
            <PhoneIcon data-icon="inline-start" /> {phone}
          </a>
        ) : null
      }
    />
  );
}

function CallFollowUp({ state }: { state: CallState }) {
  const unanswered = ['sem-resposta', 'tela-enviada', 'tela-ninguem'].includes(
    state,
  );
  const status = {
    aguardando: 'Enviada há 40 s · aguardando resposta',
    indo: 'Marcos respondeu: "Estou indo"',
    'nao-pode': 'Os dois responderam: "Não posso ir"',
    'sem-resposta': 'Sem resposta há 2 min',
    'tela-enviada': 'Sem resposta há 2 min',
    'tela-ninguem': 'Sem resposta há 2 min',
  }[state];
  return (
    <Phone
      title="Chamada da Ana"
      back="crianca"
      footer={
        state === 'indo' ? (
          <Go to="chamada-resolver">Encerrar chamada</Go>
        ) : state === 'aguardando' ? (
          <Go to="chamada-resolver" variant="outline">
            Encerrar chamada
          </Go>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Go to="chamada-aguardando" variant="outline">
                Chamar de novo
              </Go>
              <Go to="chamada-tela-enviada" variant="outline">
                <MonitorUp data-icon="inline-start" /> Mostrar na tela
              </Go>
            </div>
            <Go to="chamada-resolver" variant="ghost">
              Encerrar chamada
            </Go>
          </>
        )
      }
    >
      <Heading sub="Motivo: está chorando e não acalma">{status}</Heading>
      {state === 'tela-enviada' ? (
        <Notice>
          <p className="flex items-center gap-2 font-bold">
            <CheckIcon aria-hidden className="size-4" /> Enviado para Carlos
            (Projeção)
          </p>
          <p>Na tela: 23 · Ana. Sai da tela quando a chamada acabar.</p>
        </Notice>
      ) : null}
      {state === 'tela-ninguem' ? (
        <Notice tone="warn">
          <p className="font-bold">Ninguém está escalado na projeção agora</p>
          <p>Avise a projeção por outro meio: número 23 · Ana.</p>
        </Notice>
      ) : null}
      <Panel>
        <h2 className="font-bold">Responsáveis</h2>
        <GuardianLine
          name="Marcos Souza"
          status={
            state === 'indo'
              ? 'Estou indo · há 30 s'
              : state === 'nao-pode'
                ? 'Não posso ir'
                : unanswered
                  ? 'Não respondeu'
                  : 'Recebeu'
          }
          phone={unanswered || state === 'nao-pode' ? '(11) 98765-4321' : ''}
        />
        <GuardianLine
          name="Júlia Souza"
          status={
            state === 'nao-pode'
              ? 'Não posso ir'
              : unanswered
                ? 'Não respondeu'
                : 'Recebeu'
          }
          phone={unanswered || state === 'nao-pode' ? '(11) 91234-5678' : ''}
        />
      </Panel>
    </Phone>
  );
}

function CallVisitor() {
  return (
    <Phone title="Chamada da Gabriela" back="sala-lista">
      <Heading sub="Família visitante: sem conta, não recebe aviso no celular.">
        Ligue para a responsável
      </Heading>
      <Panel>
        <GuardianLine
          name="Sônia Alves"
          status="Contato do balcão"
          phone="(11) 99876-0000"
        />
      </Panel>
      <Go to="chamada-tela-enviada" variant="outline">
        <MonitorUp data-icon="inline-start" /> Mostrar na tela: 39 · Gabriela
      </Go>
      <Go to="chamada-resolver" variant="ghost">
        Encerrar chamada
      </Go>
    </Phone>
  );
}

function CallResolve() {
  return (
    <Phone
      title="Encerrar chamada"
      back="chamada-indo"
      footer={<Go to="sala-lista">Encerrar</Go>}
    >
      <Heading sub="Fica no histórico da Ana. A nota é opcional.">
        Como terminou?
      </Heading>
      <Textarea
        aria-label="Nota"
        placeholder="Ex.: o pai veio, ela acalmou e voltou para a sala"
        className="min-h-28"
      />
    </Phone>
  );
}

// Retirada after a scan: Souza family, Ana here, João at the other point.
function PickupList({
  restricted,
  delivered,
}: {
  restricted?: boolean;
  delivered?: boolean;
}) {
  return (
    <Phone
      title="Retirada · código 4821"
      back="retirada"
      footer={
        restricted ? (
          <Go to="lideranca-chamada" variant="outline">
            <ShieldAlert data-icon="inline-start" /> Chamar liderança
          </Go>
        ) : (
          <Go to="lideranca-chamada" variant="ghost">
            Não confere? Chamar liderança
          </Go>
        )
      }
    >
      {restricted ? (
        <div className="radius-surface border border-destructive/40 bg-destructive/10 p-3 text-destructive">
          <p className="font-bold">
            Júlia Souza não pode retirar a Ana · chame a liderança
          </p>
        </div>
      ) : null}
      <Panel>
        <h2 className="font-bold">Quem pode retirar</h2>
        <p className="text-muted-foreground">
          Confira o rosto e o nome de quem está na porta.
        </p>
        <Row
          lead={<Initials name="Marcos Souza" className="size-14 text-lg" />}
          title="Marcos Souza"
          detail="Pai"
        />
        <Row
          lead={<Initials name="Júlia Souza" className="size-14 text-lg" />}
          title="Júlia Souza"
          detail={
            restricted ? (
              <span className="font-bold text-destructive">
                Não pode retirar a Ana
              </span>
            ) : (
              'Mãe'
            )
          }
        />
        <Row
          lead={<Initials name="Teresa Lima" className="size-14 text-lg" />}
          title="Teresa Lima"
          detail={
            <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
              <UserCheck aria-hidden className="size-4" /> Autorizada hoje ·
              conferir documento
            </span>
          }
        />
      </Panel>
      <Panel>
        <h2 className="font-bold">Crianças deste check-in</h2>
        <Row
          lead={<Initials name={ana.name} />}
          title={`${ana.name} · nº ${ana.n}`}
          detail={delivered ? 'Entregue às 11:42 para Marcos' : 'Maternal'}
          action={
            delivered ? (
              <CheckIcon aria-label="Entregue" className="size-5" />
            ) : (
              <Go to="retirada-entregue" className="w-auto">
                Entregar Ana
              </Go>
            )
          }
        />
        <Row
          lead={<Initials name="João Souza" />}
          title="João Souza · nº 23"
          detail={
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden className="size-4" /> na sala Exploradores ·
              ponto Kids 5-13
            </span>
          }
        />
      </Panel>
      {delivered ? (
        <Notice>
          <p>O check-in fecha quando o João for entregue no ponto Kids 5-13.</p>
        </Notice>
      ) : null}
    </Phone>
  );
}

function PickupClosed() {
  return (
    <Phone title="Retirada · código 7310" back="retirada">
      <Notice>
        <p className="flex items-center gap-2 font-bold">
          <CheckIcon aria-hidden className="size-4" /> Bento entregue para Paula
          Lima
        </p>
        <p>Check-in encerrado. Era a última criança.</p>
      </Notice>
      <Go to="retirada">Próxima retirada</Go>
    </Phone>
  );
}

function PickupNoMatch() {
  return (
    <Phone title="Retirada" back="retirada">
      <Heading sub="Não entregue nenhuma criança. A liderança confere a pessoa e decide.">
        Código não encontrado
      </Heading>
      <p className="text-muted-foreground">
        Sem código, ou quem está na porta não está na lista: chame a liderança.
      </p>
      <Go to="lideranca-chamada">
        <ShieldAlert data-icon="inline-start" /> Chamar liderança
      </Go>
      <Go to="retirada" variant="outline">
        Digitar de novo
      </Go>
    </Phone>
  );
}

function LeaderCalled() {
  return (
    <Phone title="Liderança chamada" back="retirada">
      <Notice>
        <p className="font-bold">Liderança avisada</p>
        <p>
          Rita e Paulo (líderes de hoje) receberam: "Chamar liderança · porta do
          ponto Kids 0-4". Peça para a pessoa aguardar na porta.
        </p>
      </Notice>
      <Go to="lider-ao-vivo" variant="ghost">
        Ver como a liderança vê
      </Go>
    </Phone>
  );
}

// Big-screen volunteer (V17): whoever is assigned at the big-screen Sector.
function ScreenPush() {
  return (
    <div className="flex flex-1 flex-col gap-3 bg-neutral-900 p-4 pt-16 text-white">
      <p className="text-center font-bold text-5xl tabular-nums">10:47</p>
      <p className="mb-6 text-center text-white/70">domingo, 14 de dezembro</p>
      {[
        ['Mostrar na tela: 23 · Ana', 'agora'],
        ['Pode tirar: 18', 'há 1 min'],
      ].map(([text, when]) => (
        <div
          key={text}
          className="radius-surface flex gap-3 bg-white/12 p-3 backdrop-blur"
        >
          <span className="radius-icon grid size-9 shrink-0 place-items-center bg-white/90 font-bold text-neutral-900">
            IS
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex justify-between text-white/70 text-xs">
              Igreja Semente <span>{when}</span>
            </span>
            <span className="block font-bold">{text}</span>
          </span>
        </div>
      ))}
      <p className="mt-auto text-center text-white/60 text-xs">
        Notificação silenciosa: não toca, só aparece.
      </p>
    </div>
  );
}

function ScreenPage() {
  const open = [
    { n: 23, name: 'Ana', since: 'há 2 min', shown: true },
    { n: 39, name: 'Gabriela', since: 'agora', shown: false },
  ];
  return (
    <Phone title="Tela" back="sala-inicio">
      <Heading sub="Você está na Projeção. Números para mostrar no telão.">
        Na tela agora
      </Heading>
      <div className="divide-y">
        {open.map((c) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: the Switch is the control
          <label key={c.n} className="flex min-h-16 items-center gap-3 py-2">
            <span className="w-16 font-bold text-3xl tabular-nums">{c.n}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{c.name}</span>
              <span className="text-muted-foreground">{c.since}</span>
            </span>
            <span className="text-muted-foreground text-xs">
              já está na tela
            </span>
            <Switch defaultChecked={c.shown} />
          </label>
        ))}
      </div>
      <p className="text-muted-foreground">
        Pode tirar: <strong className="text-foreground">18</strong> (há 1 min)
      </p>
    </Phone>
  );
}

const screen = (node: ReactNode) => () => node;

export const ROOM: Area = {
  group: 'Sala e porta',
  variants: { A: 'Abas', B: 'Porta primeiro', C: 'Rostos' },
  screens: [
    ['sala-inicio', 'Início: voluntário da sala (3 variantes)', HomeRoom],
    ['sala-lista', 'Lista da sala (3 variantes)', RoomListScreen],
    ['retirada', 'Retirada (3 variantes)', PickupScreen],
    ['inicio-balcao', 'Início: voluntário do balcão', screen(<HomeDesk />)],
    ['crianca', 'Criança (detalhe)', screen(<ChildDetail />)],
    ['etiqueta-de-novo', 'Etiqueta de novo', screen(<Reprint />)],
    ['mudar-sala', 'Mudar de sala', screen(<Move />)],
    ['mudar-sala-feito', 'Mudar de sala: feito', screen(<MoveDone />)],
    ['chamar', 'Chamar: motivo', screen(<CallReason />)],
    [
      'chamada-aguardando',
      'Chamada: aguardando',
      screen(<CallFollowUp state="aguardando" />),
    ],
    [
      'chamada-indo',
      'Chamada: "Estou indo"',
      screen(<CallFollowUp state="indo" />),
    ],
    [
      'chamada-nao-pode',
      'Chamada: "Não posso ir"',
      screen(<CallFollowUp state="nao-pode" />),
    ],
    [
      'chamada-sem-resposta',
      'Chamada: sem resposta',
      screen(<CallFollowUp state="sem-resposta" />),
    ],
    [
      'chamada-tela-enviada',
      'Chamada: mostrada na tela',
      screen(<CallFollowUp state="tela-enviada" />),
    ],
    [
      'chamada-tela-ninguem',
      'Chamada: ninguém na projeção',
      screen(<CallFollowUp state="tela-ninguem" />),
    ],
    [
      'chamada-visitante',
      'Chamada: visitante (ligar)',
      screen(<CallVisitor />),
    ],
    ['chamada-resolver', 'Chamada: encerrar', screen(<CallResolve />)],
    ['retirada-lista', 'Retirada: conferir e entregar', screen(<PickupList />)],
    [
      'retirada-entregue',
      'Retirada: Ana entregue',
      screen(<PickupList delivered />),
    ],
    [
      'retirada-fechada',
      'Retirada: check-in encerrado',
      screen(<PickupClosed />),
    ],
    [
      'retirada-restrita',
      'Retirada: responsável restrito',
      screen(<PickupList restricted />),
    ],
    [
      'retirada-sem-par',
      'Retirada: código não encontrado',
      screen(<PickupNoMatch />),
    ],
    ['lideranca-chamada', 'Liderança chamada', screen(<LeaderCalled />)],
    ['tela-push', 'Projeção: notificações', screen(<ScreenPush />)],
    ['tela', 'Projeção: página Tela', screen(<ScreenPage />)],
  ],
};
