// PROTOTYPE (wayfinder #1094). Shared pieces for the team screens: shell, navigation, fake service.
// Stateless bits come from the Guardian prototype kit (#1093).
import { useNavigate, useSearch } from '@tanstack/react-router';
import {
  Accessibility,
  ArrowLeft,
  Bell,
  Brain,
  HeartPulse,
  Menu,
  Wheat,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export {
  Check,
  Field,
  Heading,
  Initials,
  Notice,
  Panel,
  Qr,
  Row,
} from '@/features/prototype-kids/kit';

export type VariantKey = 'A' | 'B' | 'C';

/** One area of the prototype: its screens, and names for its three variants. */
export interface Area {
  group: string;
  /** What A/B/C mean on this area's core screens. */
  variants: Record<VariantKey, string>;
  /** [id, label, screen, wide?]: a wide screen is drawn at desktop width. */
  screens: [
    string,
    string,
    (props: { v: VariantKey }) => ReactNode,
    boolean?,
  ][];
}

export function useGo() {
  const navigate = useNavigate();
  const { v } = useSearch({ from: '/prototype/kids-equipe' });
  return (tela: string) =>
    navigate({ to: '/prototype/kids-equipe', search: { tela, v } });
}

/** The app's mobile header + scroll area + an optional pinned action bar. */
export function Phone({
  title,
  back,
  footer,
  children,
}: {
  title?: string;
  back?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const go = useGo();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-16 shrink-0 items-center gap-2 border-sidebar-border border-b bg-sidebar px-4">
        {back ? (
          <Button
            variant="ghost"
            size="icon-touch"
            aria-label="Voltar"
            onClick={() => go(back)}
          >
            <ArrowLeft />
          </Button>
        ) : (
          <span className="radius-icon grid size-9 place-items-center bg-primary/12 font-bold text-primary">
            IS
          </span>
        )}
        <h1 className="min-w-0 flex-1 truncate font-bold text-sm">
          {back ? title : 'Igreja Semente'}
        </h1>
        <Button variant="outline" size="icon-touch" aria-label="Notificações">
          <Bell />
        </Button>
        <Button variant="outline" size="icon-touch" aria-label="Abrir menu">
          <Menu />
        </Button>
      </header>
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 text-sm leading-relaxed *:shrink-0">
        {children}
      </main>
      {footer ? (
        <footer className="flex shrink-0 flex-col gap-2 border-t bg-sidebar p-4">
          {footer}
        </footer>
      ) : null}
    </div>
  );
}

/** A button that navigates to another prototype screen. */
export function Go({
  to,
  children,
  variant = 'default',
  className,
}: {
  to: string;
  children: ReactNode;
  variant?: React.ComponentProps<typeof Button>['variant'];
  className?: string;
}) {
  const go = useGo();
  return (
    <Button
      variant={variant}
      className={cn('w-full', className)}
      onClick={() => go(to)}
    >
      {children}
    </Button>
  );
}

// ── Fake service: Sunday 10h, Igreja Semente ───────────────────────────────

export const CARE = {
  neuro: ['Neurodivergência', Brain],
  alergia: ['Alergia ou restrição alimentar', Wheat],
  medica: ['Condição médica', HeartPulse],
  mobilidade: ['Mobilidade ou apoio físico', Accessibility],
} as const;
export type CareKey = keyof typeof CARE;

/** Care stamps as icons, the way the Child tag prints them. */
export function Stamps({ care }: { care: readonly CareKey[] }) {
  return (
    <span className="inline-flex gap-1">
      {care.map((k) => {
        const [label, Icon] = CARE[k];
        return (
          <Icon
            key={k}
            aria-label={label}
            className="size-4 text-foreground/80"
          />
        );
      })}
    </span>
  );
}

export const POINTS = {
  p04: { name: 'Kids 0-4', rooms: ['Berçário', 'Maternal'] },
  p513: { name: 'Kids 5-13', rooms: ['Exploradores', 'Pré-adolescentes'] },
};

export const ROOMS = [
  {
    name: 'Berçário',
    point: 'Kids 0-4',
    ages: '0-2 anos',
    capacity: 12,
    kids: 11,
    volunteers: 3,
  },
  {
    name: 'Maternal',
    point: 'Kids 0-4',
    ages: '3-4 anos',
    capacity: 25,
    kids: 28,
    volunteers: 3,
  },
  {
    name: 'Exploradores',
    point: 'Kids 5-13',
    ages: '5-8 anos',
    capacity: 30,
    kids: 19,
    volunteers: 4,
  },
  {
    name: 'Pré-adolescentes',
    point: 'Kids 5-13',
    ages: '9-13 anos',
    capacity: 25,
    kids: 9,
    volunteers: 1,
  },
];

export interface Kid {
  id: string;
  name: string;
  age: string;
  /** Call number shown on the big screen and the tags. */
  n: number;
  care: CareKey[];
  guardians: string[];
  tagNote?: string;
  noTag?: boolean;
  call?: 'aberta' | 'indo' | 'nao-pode' | 'sem-resposta';
  /** Shown as "a caminho": checked in, not yet at this point. */
  awaiting?: boolean;
  /** Guardian contact (desk visitor), no account. */
  visitor?: boolean;
}

/** Maternal (3-4 anos), Kids 0-4 point: the volunteer's Room in most screens. */
export const MATERNAL: Kid[] = [
  {
    id: 'ana',
    name: 'Ana Souza',
    age: '3 anos',
    n: 23,
    care: ['alergia'],
    guardians: ['Marcos Souza', 'Júlia Souza'],
    tagNote: 'Sem amendoim',
    call: 'aberta',
  },
  {
    id: 'bento',
    name: 'Bento Lima',
    age: '4 anos',
    n: 31,
    care: [],
    guardians: ['Paula Lima'],
  },
  {
    id: 'cecilia',
    name: 'Cecília Ramos',
    age: '3 anos',
    n: 12,
    care: ['neuro'],
    guardians: ['Tiago Ramos', 'Rita Ramos'],
    tagNote: 'Fone para barulho na mochila',
  },
  {
    id: 'davi',
    name: 'Davi Martins',
    age: '4 anos',
    n: 44,
    care: [],
    guardians: ['Lúcia Martins'],
    noTag: true,
  },
  {
    id: 'elisa',
    name: 'Elisa Costa',
    age: '3 anos',
    n: 18,
    care: ['medica', 'alergia'],
    guardians: ['Bruno Costa'],
    call: 'sem-resposta',
  },
  {
    id: 'felipe',
    name: 'Felipe Nunes',
    age: '4 anos',
    n: 27,
    care: [],
    guardians: ['Carla Nunes', 'Rafael Nunes'],
    call: 'indo',
  },
  {
    id: 'gabi',
    name: 'Gabriela Alves',
    age: '3 anos',
    n: 39,
    care: [],
    guardians: ['Sônia Alves'],
    visitor: true,
  },
  {
    id: 'heitor',
    name: 'Heitor Prado',
    age: '4 anos',
    n: 24,
    care: ['mobilidade'],
    guardians: ['Laura Prado'],
  },
  {
    id: 'isis',
    name: 'Ísis Moura',
    age: '3 anos',
    n: 52,
    care: [],
    guardians: ['Pedro Moura'],
    awaiting: true,
  },
];
