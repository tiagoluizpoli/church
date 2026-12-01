// PROTOTYPE (wayfinder #1095): pieces mounted inside existing pages (Ministry settings and
// Structure, Church settings). Fake state keyed by the real Ministry/Sector ids. Never merge.
import { Link } from '@tanstack/react-router';
import { Printer } from 'lucide-react';
import { useState } from 'react';
import { KidsLink, NumberField, ProtoBar, QrPanel, SwitchRow } from './kit';
import {
  ageLabel,
  BIG_SCREEN_SECTORS,
  type ProtoRoom,
  update,
  useProto,
} from './store';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useMinistry } from '@/features/ministries/ministry-queries';

interface CheckinSwitchSectionProps {
  ministryId: string;
  name: string;
}

interface RoomButtonProps {
  ministryId: string;
  ministryName: string;
  sector: { id: string; name: string };
}

interface RoomDialogProps {
  sector: { id: string; name: string };
  ministryName: string;
  existing?: ProtoRoom;
  onClose: () => void;
}

interface WrapUpPanelProps {
  ministryId: string;
}

interface RoomBadgeProps {
  sectorName: string;
  ministryName: string;
}

/** Ministry › Settings (ChurchAdmin): S2 switch, S3 turn-off block and confirmation. */
export function CheckinSwitchSection({
  ministryId,
  name,
}: CheckinSwitchSectionProps) {
  const s = useProto();
  // Keyed by name so the seeded fake state lines up with the real "Kids" Ministry.
  const on = name in s.checkinMinistries;
  const [confirmOff, setConfirmOff] = useState(false);
  const setOn = (next: boolean) =>
    update((st) => {
      const rest = { ...st.checkinMinistries };
      if (next)
        rest[name] = { name, wrapUp: 30, closeMode: 'fim', closeMin: 30 };
      else delete rest[name];
      return { checkinMinistries: rest };
    });
  return (
    <section className="surface-panel space-y-4 p-4">
      <h2 className="font-semibold text-lg">Check-in do Kids</h2>
      <SwitchRow
        label="Check-in de crianças"
        hint={
          on ? (
            <>
              Ligado. Os líderes deste ministério cuidam do Kids da igreja toda,
              na área <KidsLink tela="inicio">Kids</KidsLink>.
            </>
          ) : (
            'Os setores deste ministério podem virar salas, com check-in, etiquetas e chamada dos pais.'
          )
        }
        checked={on}
        onChange={(next) => (next ? setOn(true) : setConfirmOff(true))}
      />
      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          {s.serviceRunning ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Não dá para desligar agora</AlertDialogTitle>
                <AlertDialogDescription>
                  Há 3 crianças com check-in aberto nas salas deste ministério.
                  Desligue depois que todas forem retiradas.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button type="button" onClick={() => setConfirmOff(false)}>
                  Entendi
                </Button>
              </AlertDialogFooter>
            </>
          ) : (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Desligar o check-in em {name}?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  As salas voltam a ser setores comuns, mas guardam o que foi
                  configurado: se ligar de novo, volta tudo. Pontos que só
                  atendem essas salas param de funcionar. O histórico de
                  presença fica.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmOff(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => {
                    setOn(false);
                    setConfirmOff(false);
                  }}
                >
                  Desligar
                </Button>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
      <ProtoBar />
    </section>
  );
}

/** Ministry › Structure: Wrap-up time lives here so Ministry leaders can edit it (S12). */
export function WrapUpPanel({ ministryId }: WrapUpPanelProps) {
  const s = useProto();
  const name = useMinistry({ ministryId }).data?.name ?? '';
  const entry = s.checkinMinistries[name];
  if (!entry) return null;
  const patch = (change: Partial<typeof entry>) =>
    update((st) => ({
      checkinMinistries: {
        ...st.checkinMinistries,
        [name]: { ...entry, ...change },
      },
    }));
  return (
    <section className="surface-panel space-y-4 p-4 md:col-span-2">
      <h2 className="font-semibold text-lg">Check-in do Kids</h2>
      <fieldset className="space-y-2">
        <legend className="font-medium text-sm">Fim do check-in</legend>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          As salas deste ministério param de receber crianças
          <NumberField
            id="close-min"
            label=""
            unit="minutos"
            value={entry.closeMin}
            onChange={(v) => patch({ closeMin: v ?? 0 })}
          />
          <Select
            value={entry.closeMode}
            onValueChange={(v) => patch({ closeMode: v as 'inicio' | 'fim' })}
          >
            <SelectTrigger aria-label="A partir de" className="w-auto">
              <SelectValue>
                {(v: string) =>
                  v === 'inicio'
                    ? 'depois que o culto começa'
                    : 'antes de o culto terminar'
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inicio">depois que o culto começa</SelectItem>
              <SelectItem value="fim">antes de o culto terminar</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-muted-foreground text-xs">
          Quem já fez check-in fica até a retirada. Depois disso, o QR do ponto
          avisa que o check-in deste culto acabou.
        </p>
      </fieldset>
      <NumberField
        id="wrap-up"
        label="Tempo de encerramento depois do último turno"
        hint="Até lá a equipe ainda pode fazer a retirada. Se cruzar com o próximo turno, a escala avisa."
        unit="minutos"
        value={entry.wrapUp}
        onChange={(v) => patch({ wrapUp: v ?? 0 })}
      />
      <ProtoBar />
    </section>
  );
}

/** Sector row: "Sala" badge with its age range. */
export function RoomBadge({ sectorName, ministryName }: RoomBadgeProps) {
  const room = useProto().rooms.find(
    (r) => r.name === sectorName && r.ministry === ministryName,
  );
  return room ? (
    <Badge variant="secondary" className="ml-2">
      Sala · {ageLabel(room)}
    </Badge>
  ) : null;
}

/** Sector row action: the "É uma sala" fields (S11), only in a check-in Ministry. */
export function RoomButton({
  ministryId,
  ministryName,
  sector,
}: RoomButtonProps) {
  const s = useProto();
  const [open, setOpen] = useState(false);
  if (!(ministryName in s.checkinMinistries)) return null;
  const existing = s.rooms.find(
    (r) => r.name === sector.name && r.ministry === ministryName,
  );
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        {existing ? 'Sala' : 'Tornar sala'}
      </Button>
      {open ? (
        <RoomDialog
          sector={sector}
          ministryName={ministryName}
          existing={existing}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

export function RoomDialog({
  sector,
  ministryName,
  existing,
  onClose,
}: RoomDialogProps) {
  const { serviceRunning } = useProto();
  const [d, setD] = useState<ProtoRoom>(
    existing ?? {
      id: sector.id,
      name: sector.name,
      ministry: ministryName,
      ageMin: null,
      ageMax: null,
      leadMin: 30,
      max: null,
      perVolunteer: null,
      hasPublishedShift: false,
    },
  );
  const save = () =>
    update((st) => ({
      rooms: existing
        ? st.rooms.map((r) => (r.id === d.id ? d : r))
        : [...st.rooms, d],
    }));
  const unRoom = () =>
    update((st) => ({
      rooms: st.rooms.filter((r) => r.id !== d.id),
      points: st.points.map((p) => ({
        ...p,
        roomIds: p.roomIds.filter((id) => id !== d.id),
      })),
      droppedPlacements: [...st.droppedPlacements, { room: d.name, count: 3 }],
    }));
  return (
    <ResponsiveFormSurface
      open
      onOpenChange={(o) => (o ? null : onClose())}
      title={`${sector.name} como sala do Kids`}
      description="Uma sala recebe crianças por check-in. Ela abre sozinha quando tem turno publicado."
      footer={
        <div className="flex w-full justify-between gap-2">
          {existing ? (
            serviceRunning ? (
              <span />
            ) : (
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  unRoom();
                  onClose();
                }}
              >
                Deixar de ser sala
              </Button>
            )
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => {
                save();
                onClose();
              }}
            >
              Salvar
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {existing && serviceRunning ? (
          <Alert>
            <AlertDescription>
              Há crianças com check-in nesta sala agora, então ela não pode
              deixar de ser sala.
            </AlertDescription>
          </Alert>
        ) : null}
        <fieldset className="space-y-2">
          <legend className="font-medium text-sm">Idade</legend>
          <div className="flex flex-wrap items-end gap-3">
            <NumberField
              id="age-min"
              label="De"
              unit="anos"
              value={d.ageMin}
              onChange={(ageMin) => setD({ ...d, ageMin })}
            />
            <NumberField
              id="age-max"
              label="Até"
              unit="anos"
              value={d.ageMax}
              onChange={(ageMax) => setD({ ...d, ageMax })}
            />
          </div>
          <p className="text-muted-foreground text-xs">
            Em branco: a sala só recebe crianças que a equipe mudar para cá ou
            que tenham esta sala fixa.
          </p>
        </fieldset>
        <div className="grid gap-4">
          <NumberField
            id="lead"
            label="Abre antes do turno"
            unit="min"
            value={d.leadMin}
            onChange={(v) => setD({ ...d, leadMin: v ?? 0 })}
          />
          <NumberField
            id="max"
            label="Até"
            unit="crianças"
            hint="Só mede, nunca barra."
            value={d.max}
            onChange={(max) => setD({ ...d, max })}
          />
          <NumberField
            id="per-vol"
            label="Crianças por voluntário"
            unit="por pessoa"
            hint="Aparece na visão ao vivo."
            value={d.perVolunteer}
            onChange={(perVolunteer) => setD({ ...d, perVolunteer })}
          />
        </div>
      </div>
    </ResponsiveFormSurface>
  );
}

/** Church settings (ChurchAdmin): sign-up link and pause (S9), big-screen Sector (V17). */
/** Church settings (ChurchAdmin): the sign-up link, its raw QR, and the pause (S9). */
export function SignupSection() {
  const s = useProto();
  const link = 'igreja.app/c/ibn-centro/cadastro';
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="space-y-4">
        <div className="space-y-2">
          <p className="font-medium text-sm">Link de cadastro</p>
          <code className="inline-block rounded-md bg-muted px-2 py-1.5 text-xs">
            {link}
          </code>
          <p className="text-muted-foreground text-xs">
            Quem se cadastra por aqui (ou pelo QR de um ponto do Kids) já entra
            como membro. Baixe o QR e use do jeito da sua igreja: no telão antes
            do culto, num banner, num cartaz.
          </p>
          <Button type="button" variant="outline" size="sm">
            <Printer /> Imprimir cartaz simples
          </Button>
        </div>
        <SwitchRow
          label="Cadastro aberto"
          hint={
            s.signupOpen
              ? 'Qualquer pessoa com o link pode criar a conta.'
              : 'Pausado: o link e os pontos do Kids mostram "Cadastro pausado, fale com a igreja". Quem já tem conta entra normalmente.'
          }
          checked={s.signupOpen}
          onChange={(signupOpen) => update(() => ({ signupOpen }))}
        />
      </div>
      <QrPanel
        seed="cadastro"
        address={link}
        note="O endereço não muda. Pausar o cadastro não invalida o QR."
      />
    </div>
  );
}

/** Church settings (ChurchAdmin): which Sector's person on duty gets Big-screen requests (V17). */
export function BigScreenSection() {
  const s = useProto();
  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="font-medium text-sm">
          Quem recebe os pedidos para o telão
        </p>
        <Select
          value={s.bigScreenSectorId ?? 'nenhum'}
          onValueChange={(v) =>
            update(() => ({
              bigScreenSectorId: v === 'nenhum' ? null : (v as string),
            }))
          }
        >
          <SelectTrigger className="w-full max-w-sm">
            <SelectValue>
              {(v: string) => {
                const b = BIG_SCREEN_SECTORS.find((x) => x.id === v);
                return b ? `${b.name} (${b.ministry})` : 'Nenhum';
              }}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="nenhum">Nenhum</SelectItem>
            {['Mídia', 'Boas-vindas'].map((ministry) => (
              <SelectGroup key={ministry}>
                <SelectLabel>{ministry}</SelectLabel>
                {BIG_SCREEN_SECTORS.filter((b) => b.ministry === ministry).map(
                  (b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ),
                )}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          {s.bigScreenSectorId
            ? 'Quando uma chamada fica sem resposta, quem está escalado neste setor recebe o número para pôr no telão.'
            : 'Sem setor, a equipe do Kids avisa a projeção por outro meio.'}{' '}
          Configurações do Kids ficam na{' '}
          <Link
            to="/app/kids"
            search={{ v: 'A', f: 'dialogo', tela: 'config' }}
            className="underline underline-offset-4"
          >
            área Kids
          </Link>
          .
        </p>
      </div>
      <ProtoBar />
    </div>
  );
}
