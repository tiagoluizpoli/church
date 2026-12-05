// PROTOTYPE (#1411 Notifications screens): throwaway, lives only on prototype/1411-notifications-screens.
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export type ProtoCategory =
  | 'escalas'
  | 'disponibilidade'
  | 'trocas'
  | 'ministerios'
  | 'eventos';

export type ProtoAction = 'Responder' | 'Resolver' | 'Preparar' | 'Aceitar';

export interface ProtoDetailLine {
  label?: 'Adicionado' | 'Removido' | 'Alterado';
  text: string;
}

export interface ProtoNotification {
  id: string;
  kind: string;
  category: ProtoCategory;
  ministry?: string;
  day: string;
  /** YYYY-MM-DD, for the Período filter. */
  date: string;
  time: string;
  title: string;
  summary: string;
  action?: ProtoAction;
  details: ProtoDetailLine[];
  message?: string;
  target: string;
  read: boolean;
}

export interface ProtoFilters {
  unreadOnly: boolean;
  category?: ProtoCategory;
  ministry?: string;
  from?: string;
  to?: string;
}

export interface KindLookResult {
  Icon: LucideIcon;
  tone: 'time' | 'serve' | 'agenda' | 'notice' | 'answer';
}

export type ProtoRow =
  | { type: 'day'; id: string; label: string }
  | { type: 'item'; id: string; item: ProtoNotification }
  | { type: 'detail'; id: string; item: ProtoNotification };

export interface ProtoItemProps {
  item: ProtoNotification;
}

export interface ProtoListProps {
  items: ProtoNotification[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
}

export interface ProtoFiltersProps {
  filters: ProtoFilters;
  onChange: (filters: ProtoFilters) => void;
}

export interface ProtoSurfaceProps {
  /** Ids shown when the surface opened: read rows stay, dimmed, until it closes. */
  shownIds: string[];
  onNavigate: () => void;
}

export interface RowButtonsProps extends ProtoItemProps {
  expanded: boolean;
  onToggle: (id: string) => void;
}

export interface ApplyFiltersInput {
  items: ProtoNotification[];
  filters: ProtoFilters;
}

export interface BuildRowsInput {
  items: ProtoNotification[];
  expanded: Set<string>;
}

export interface EmptyFilteredProps {
  onClear: () => void;
}

export interface AllReadLineProps {
  text: string;
  linkText: string;
  onNavigate?: () => void;
}

export interface SeeAllProps {
  onNavigate: () => void;
}

export interface BellRowProps extends ProtoItemProps {
  onNavigate: () => void;
}

export interface OpenAreaProps extends ProtoItemProps {
  /** Runs before navigating, e.g. to close the bell. */
  onNavigate?: () => void;
  className?: string;
  children: ReactNode;
}

export interface TitleProps extends ProtoItemProps {
  /** Wrap to two lines instead of one truncated line. */
  clamp?: boolean;
}

export interface ListHeaderProps {
  items: ProtoNotification[];
}
