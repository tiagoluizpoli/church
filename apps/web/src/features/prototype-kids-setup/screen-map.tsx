// PROTOTYPE (wayfinder #1095): every Kids screen across the three prototypes, grouped by who
// sees it, so the owner can reach any of them from the prototype bar. Never merge.
import { X } from 'lucide-react';
import { useMinistryList } from '@/features/ministries/ministry-queries';

interface ScreenMapProps {
  onClose: () => void;
}

interface MapEntry {
  label: string;
  href: string;
  note?: string;
}

interface MapGroup {
  who: string;
  entries: MapEntry[];
}

const kids = (tela: string) => `/app/kids?v=A&f=dialogo&tela=${tela}`;

function groups(kidsMinistryId: string | undefined): MapGroup[] {
  const ministry = (tab: string) =>
    kidsMinistryId
      ? `/app/ministries/${kidsMinistryId}/${tab}`
      : '/app/ministries';
  return [
    {
      who: 'Administração da igreja (ChurchAdmin)',
      entries: [
        {
          label: 'Ligar o check-in no ministério',
          href: ministry('settings'),
          note: 'Ministério Kids › Configurações',
        },
        {
          label: 'Cadastro (link e QR) e telão',
          href: '/app/church-settings',
          note: 'Configurações da igreja, perto do fim',
        },
      ],
    },
    {
      who: 'Líderes do Kids (líder de ministério com check-in ou admin)',
      entries: [
        {
          label: 'Vamos preparar o Kids (só enquanto falta algo)',
          href: kids('preparar'),
        },
        { label: 'Ao vivo: quem está em cada sala', href: kids('ao-vivo') },
        { label: 'Salas da igreja', href: kids('salas') },
        {
          label: 'Salas no setor, fim do check-in e encerramento',
          href: ministry('operational'),
          note: 'Ministério Kids › Estrutura',
        },
        { label: 'Pontos de check-in', href: kids('pontos') },
        { label: 'Cartaz de um ponto', href: `${kids('cartaz')}&id=p-03` },
        { label: 'Crianças', href: kids('criancas') },
        {
          label: 'Uma criança: sala fixa e restrição',
          href: `${kids('crianca')}&id=c3`,
        },
        { label: 'Visitantes', href: kids('visitantes') },
        { label: 'Configurações do Kids', href: kids('config') },
        {
          label: 'Telas do líder no culto',
          href: '/prototype/kids-equipe?tela=lider-inicio',
          note: 'protótipo da equipe',
        },
      ],
    },
    {
      who: 'Equipe no culto (escalados no turno)',
      entries: [
        {
          label: 'Impressora virtual do ponto',
          href: '/prototype/kids-impressora?ponto=p-03',
        },
        {
          label: 'Voluntário da sala',
          href: '/prototype/kids-equipe?tela=sala-inicio',
          note: 'protótipo da equipe',
        },
        {
          label: 'Balcão (check-in sem app)',
          href: '/prototype/kids-equipe?tela=balcao-inicio',
          note: 'protótipo da equipe',
        },
      ],
    },
    {
      who: 'Responsáveis (pais, no celular)',
      entries: [
        {
          label: 'Hoje no Kids e o código de retirada',
          href: '/prototype/kids?tela=inicio',
          note: 'protótipo dos responsáveis',
        },
      ],
    },
  ];
}

export function ScreenMap({ onClose }: ScreenMapProps) {
  const list = useMinistryList({ enabled: true });
  const kidsId = list.data?.ministries.find((m) => m.name === 'Kids')?.id;
  return (
    <div
      role="dialog"
      aria-label="Telas do protótipo"
      className="dark absolute bottom-full left-1/2 mb-2 max-h-[70vh] w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 space-y-4 overflow-y-auto rounded-xl bg-neutral-950 p-4 text-sm text-white shadow-xl ring-1 ring-white/15"
    >
      <div className="flex items-center justify-between">
        <p className="font-semibold">Todas as telas do Kids, por quem vê</p>
        <button
          type="button"
          aria-label="Fechar"
          className="grid size-8 place-items-center rounded-md hover:bg-white/10"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      {groups(kidsId).map((g) => (
        <section key={g.who} className="space-y-1">
          <h3 className="font-semibold text-amber-300 text-xs">{g.who}</h3>
          <ul>
            {g.entries.map((e) => (
              <li key={e.label}>
                <a
                  href={e.href}
                  className="flex items-baseline justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-white/10"
                >
                  <span>{e.label}</span>
                  {e.note ? (
                    <span className="shrink-0 text-white/60 text-xs">
                      {e.note}
                    </span>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-white/60 text-xs">
        Você está como administradora, então vê tudo. Na igreja real, a área
        Kids só aparece para líderes do Kids e admins, depois que um ministério
        liga o check-in.
      </p>
    </div>
  );
}
