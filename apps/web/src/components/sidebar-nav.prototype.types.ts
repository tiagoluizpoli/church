import type { LucideIcon } from 'lucide-react';

export interface ProtoItem {
  label: string;
  /** Missing on placeholder Kids items: they toast instead of navigating. */
  to?: string;
  icon: LucideIcon;
}

export interface ProtoModule {
  key: string;
  name: string;
  icon: LucideIcon;
  mine: ProtoItem[];
  manage: ProtoItem[];
}

/** A rendered node: a heading that collapses, or a plain item. */
export type ProtoNode =
  | { kind: 'item'; item: ProtoItem }
  | {
      kind: 'group';
      id: string;
      label: string;
      level: 1 | 2;
      children: ProtoNode[];
    }
  | { kind: 'divider'; id: string };

export interface PrototypeNavProps {
  pathname: string;
  variant: 'sidebar' | 'collapsed' | 'drawer';
  onNavigate?: () => void;
}
