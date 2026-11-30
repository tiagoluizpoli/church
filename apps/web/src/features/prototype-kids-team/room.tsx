// PROTOTYPE (wayfinder #1094). Room and door: the room's people on a service day.
// As decided on #1094: the tabbed Room hub (Lista / Retirada / Chamadas) with one "Escanear" on top.
import {
  BellRing,
  Check as CheckIcon,
  ChevronRight,
  MapPin,
  MonitorUp,
  Phone as PhoneIcon,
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
} from './kit';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

function KidRow({ kid, outOfRange }: { kid: Kid; outOfRange?: boolean }) {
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
        {outOfRange ? (
          <Badge
            variant="outline"
            className="border-amber-600/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
          >
            fora da faixa · {kid.age}
          </Badge>
        ) : null}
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

/** No open Room fits his age, so he went to the point's first Room with a Kids alert. */
const lucas: Kid = {
  id: 'lucas',
  name: 'Lucas Pereira',
  age: '5 anos',
  n: 61,
  care: [],
  guardians: ['Renata Pereira'],
};

function RoomList() {
  return (
    <div className="space-y-3">
      <Notice tone="warn">
        <p>
          <strong>Lucas (5 anos)</strong> ficou no Maternal: nenhuma sala aberta
          é da idade dele. A liderança foi avisada e pode mudá-lo de sala.
        </p>
      </Notice>
      <div className="divide-y">
        {present.map((k) => (
          <KidRow key={k.id} kid={k} />
        ))}
        <KidRow kid={lucas} outOfRange />
        {awaiting.map((k) => (
          <AwaitingRow key={k.id} kid={k} />
        ))}
      </div>
    </div>
  );
}

/** Type the Pickup code when the camera can't read it. */
function CodeBar() {
  const go = useGo();
  return (
    <div className="flex gap-2">
      <Input
        aria-label="Código de retirada"
        placeholder="Digite o código (ex.: H7K 4MX)"
        autoCapitalize="characters"
        className="min-w-0 flex-1"
      />
      <Button variant="outline" onClick={() => go('retirada-lista')}>
        Conferir
      </Button>
    </div>
  );
}

function RoomCard() {
  return (
    <Panel>
      <h2 className="font-bold text-base">
        Você está no Maternal · {present.length + 1} crianças
      </h2>
      <p className="text-muted-foreground">
        Ponto Kids 0-4 · {awaiting.length} a caminho · culto das 10h
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Go to="sala-lista">Lista da sala</Go>
        <Go to="retirada" variant="outline">
          Retirada
        </Go>
      </div>
    </Panel>
  );
}

function HubTabs({ tab }: { tab: 'lista' | 'retirada' }) {
  return (
    <Phone title="Maternal" back="sala-inicio">
      <Go to="escanear" className="h-12 text-base">
        <ScanLine data-icon="inline-start" /> Escanear
      </Go>
      <Tabs defaultValue={tab}>
        <TabsList className="h-11! w-full">
          <TabsTrigger value="lista">Lista ({present.length + 1})</TabsTrigger>
          <TabsTrigger value="retirada">Retirada</TabsTrigger>
          <TabsTrigger value="chamadas">Chamadas ({calls.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="lista">
          <RoomList />
        </TabsContent>
        <TabsContent value="retirada" className="space-y-4 pt-2">
          <p>
            Escaneie o código de retirada ou a etiqueta do responsável. Se a
            câmera não ler, digite:
          </p>
          <CodeBar />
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

function HomeRoom() {
  return (
    <Phone>
      <RoomCard />
      <Panel>
        <h2 className="font-bold">Suas próximas escalas</h2>
        <p className="text-muted-foreground">Domingo, 14 dez · Maternal</p>
      </Panel>
    </Phone>
  );
}

/** One scanner for every code: Pickup code, Guardian tag or Child tag. */
function Scan() {
  return (
    <Phone title="Escanear" back="sala-lista">
      <div className="radius-surface grid aspect-square place-items-center bg-neutral-900 text-white/70">
        <ScanLine aria-hidden className="size-24" />
      </div>
      <p>
        Aponte para o código de retirada, a etiqueta do responsável ou a
        etiqueta da criança.
      </p>
      <CodeBar />
      <Panel>
        <h2 className="font-bold">Simular leitura (protótipo)</h2>
        <Go to="retirada-lista" variant="outline">
          Código de retirada da família Souza
        </Go>
        <Go to="escanear-crianca" variant="outline">
          Etiqueta da criança: Ana
        </Go>
        <Go to="escanear-a-caminho" variant="outline">
          No ponto Kids 5-13: código dos Souza (João a caminho)
        </Go>
      </Panel>
    </Phone>
  );
}

/** The team at the second point scans the code: the Awaiting drop-off Child is checked in here. */
function ScanAwaiting() {
  return (
    <Phone title="Exploradores · ponto Kids 5-13" back="escanear">
      <Notice>
        <p className="flex items-center gap-2 font-bold">
          <CheckIcon aria-hidden className="size-4" /> João Souza entrou no
          Exploradores
        </p>
        <p>
          Check-in nº 23 · código H7K 4MX. A etiqueta do João saiu aqui, no
          ponto Kids 5-13. Ele já está na lista da sala.
        </p>
      </Notice>
      <Go to="sala-lista" variant="outline">
        Voltar para a lista
      </Go>
    </Phone>
  );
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

function ChildDetail({ back = 'sala-lista' }: { back?: string }) {
  return (
    <Phone
      title={ana.name}
      back={back}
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
        <GuardianLine
          name="Marcos Souza"
          status="Fez o check-in"
          phone="(11) 98765-4321"
        />
        <GuardianLine
          name="Júlia Souza"
          status="Responsável"
          phone="(11) 91234-5678"
        />
        <p className="text-muted-foreground text-xs">
          Os telefones aparecem enquanto há uma chamada aberta.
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
  | 'tela-ninguem'
  | 'sem-celular';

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
  const noPush = state === 'sem-celular';
  const status = {
    aguardando: 'Enviada há 40 s · aguardando resposta',
    indo: 'Marcos respondeu: "Estou indo"',
    'nao-pode': 'Os dois responderam: "Não posso ir"',
    'sem-resposta': 'Sem resposta há 2 min',
    'tela-enviada': 'Sem resposta há 2 min',
    'tela-ninguem': 'Sem resposta há 2 min',
    'sem-celular': 'Nenhum responsável recebe chamada no celular',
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
      {noPush ? (
        <Notice tone="warn">
          <p>
            Ninguém está com as notificações ligadas. Ligue para um responsável
            ou mostre o número no telão agora.
          </p>
        </Notice>
      ) : null}
      {state === 'tela-enviada' ? (
        <Notice>
          <p className="flex items-center gap-2 font-bold">
            <CheckIcon aria-hidden className="size-4" /> Enviado para Carlos
            (Projeção)
          </p>
          <p>
            Na tela: 23 · Ana. O número sai da página Tela quando a chamada
            acabar.
          </p>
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
                : noPush
                  ? 'Notificações desligadas'
                  : unanswered
                    ? 'Não respondeu'
                    : 'Recebeu'
          }
          phone="(11) 98765-4321"
        />
        <GuardianLine
          name="Júlia Souza"
          status={
            state === 'nao-pode'
              ? 'Não posso ir'
              : noPush
                ? 'Notificações desligadas'
                : unanswered
                  ? 'Não respondeu'
                  : 'Recebeu'
          }
          phone="(11) 91234-5678"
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
// The volunteer picks the adult at the door first; only then "Entregar" appears.
const ADULTS = [
  { name: 'Marcos Souza', detail: 'Pai' },
  { name: 'Júlia Souza', detail: 'Mãe' },
  { name: 'Teresa Lima', detail: 'Autorizada até 31/12 · conferir documento' },
];

function PickupList({
  restricted,
  delivered,
}: {
  restricted?: boolean;
  delivered?: boolean;
}) {
  const [adult, setAdult] = useState<string | null>(
    delivered ? 'Marcos Souza' : null,
  );
  const first = adult?.split(' ')[0];
  return (
    <Phone
      title="Retirada · código H7K 4MX"
      back="retirada"
      footer={
        restricted ? (
          <Go to="lideranca-chamada" variant="outline">
            <ShieldAlert data-icon="inline-start" /> Chamar liderança
          </Go>
        ) : (
          <Go to="lideranca-chamada" variant="ghost">
            Ninguém confere? Chamar liderança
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
        <h2 className="font-bold">Quem está na porta?</h2>
        <p className="text-muted-foreground">
          Confira rosto e nome e toque na pessoa. Autorizados mostram documento.
        </p>
        {ADULTS.map((a) => {
          const blocked = restricted && a.name === 'Júlia Souza';
          return (
            <Row
              key={a.name}
              lead={<Initials name={a.name} className="size-14 text-lg" />}
              title={a.name}
              detail={
                blocked ? (
                  <span className="font-bold text-destructive">
                    Não pode retirar a Ana
                  </span>
                ) : a.name === 'Teresa Lima' ? (
                  <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-300">
                    <UserCheck aria-hidden className="size-4" /> {a.detail}
                  </span>
                ) : (
                  a.detail
                )
              }
              action={
                blocked ? null : adult === a.name ? (
                  <CheckIcon
                    aria-label="Escolhida"
                    className="size-6 text-primary"
                  />
                ) : (
                  <Button
                    variant="outline"
                    disabled={delivered}
                    onClick={() => setAdult(a.name)}
                  >
                    É esta pessoa
                  </Button>
                )
              }
            />
          );
        })}
      </Panel>
      <Panel>
        <h2 className="font-bold">Crianças deste check-in</h2>
        <Row
          lead={<Initials name={ana.name} />}
          title={`${ana.name} · nº ${ana.n}`}
          detail={
            delivered ? 'Entregue às 11:42 para Marcos Souza' : 'Maternal'
          }
          action={
            delivered ? (
              <CheckIcon aria-label="Entregue" className="size-5" />
            ) : adult ? (
              <Go to="retirada-entregue" className="w-auto">
                Entregar Ana a {first}
              </Go>
            ) : null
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
        {adult || delivered ? null : (
          <p className="text-muted-foreground">
            Escolha quem está na porta para entregar.
          </p>
        )}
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
    <Phone title="Retirada · código R3D 9PK" back="retirada">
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
      {[['Mostrar na tela: 23 · Ana', 'agora']].map(([text, when]) => (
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
    { n: 23, name: 'Ana', since: 'há 2 min' },
    { n: 39, name: 'Gabriela', since: 'agora' },
  ];
  return (
    <Phone title="Tela" back="sala-inicio">
      <Heading sub="Você está na Projeção. Números para mostrar no telão agora.">
        Na tela agora
      </Heading>
      <div className="divide-y">
        {open.map((c) => (
          <div key={c.n} className="flex min-h-16 items-center gap-3 py-2">
            <span className="w-16 font-bold text-3xl tabular-nums">{c.n}</span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{c.name}</span>
              <span className="text-muted-foreground">{c.since}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="text-muted-foreground">
        A lista se atualiza sozinha. Quando a chamada acaba, o número some
        daqui: tire do telão.
      </p>
    </Phone>
  );
}

const screen = (node: ReactNode) => () => node;

export const ROOM: Area = {
  group: 'Sala e porta',
  screens: [
    ['sala-inicio', 'Início: voluntário da sala', screen(<HomeRoom />)],
    ['sala-lista', 'Lista da sala', screen(<HubTabs tab="lista" />)],
    ['retirada', 'Retirada', screen(<HubTabs tab="retirada" />)],
    ['escanear', 'Escanear', screen(<Scan />)],
    [
      'escanear-crianca',
      'Escanear: etiqueta da criança',
      screen(<ChildDetail back="escanear" />),
    ],
    [
      'escanear-a-caminho',
      'Escanear: criança a caminho chegou',
      screen(<ScanAwaiting />),
    ],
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
    [
      'chamada-sem-celular',
      'Chamada: ninguém recebe no celular',
      screen(<CallFollowUp state="sem-celular" />),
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
