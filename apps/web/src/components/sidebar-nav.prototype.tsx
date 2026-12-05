// PROTOTYPE (#1415 Sidebar with Modules: screens): throwaway, lives only on prototype/1415-sidebar-modules.
// Three nestings of one permission-filtered list, switchable via ?variant=, ?state= (role + Modules on)
// and ?names= (the mine / managing headings). Kids items are placeholders that only stress the shape.
import { Link, useSearch } from '@tanstack/react-router';
import {
  Baby,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  Church,
  ClipboardList,
  Clock,
  DoorOpen,
  House,
  Layers,
  LayoutTemplate,
  ScanLine,
  School,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { PrototypeSwitcher } from '@/components/prototype-switcher';
import type {
  ProtoItem,
  ProtoModule,
  ProtoNode,
  PrototypeNavProps,
} from '@/components/sidebar-nav.prototype.types';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const VARIANTS = [
  { key: 'A', name: 'N1 · Módulo → minha parte / gestão' },
  { key: 'B', name: 'N2 · Minha parte / gestão → Módulo' },
  { key: 'C', name: 'N1 sem subtítulos (só divisória)' },
];

const STATES = [
  { key: 'leader', name: 'Líder que serve · 2 módulos' },
  { key: 'admin', name: 'Admin que serve · 2 módulos' },
  { key: 'admin-1', name: 'Admin que serve · só Escala' },
  { key: 'volunteer', name: 'Voluntário · 2 módulos' },
  { key: 'volunteer-1', name: 'Voluntário · só Escala' },
];

const NAMES = [
  { key: 'parte', name: 'Minha parte / Gestão' },
  { key: 'servindo', name: 'Servindo / Gestão' },
  { key: 'para', name: 'Para mim / Para organizar' },
  { key: 'eu', name: 'Eu sirvo / Eu organizo' },
];

const NAME_PAIRS: Record<string, [string, string]> = {
  parte: ['Minha parte', 'Gestão'],
  servindo: ['Servindo', 'Gestão'],
  para: ['Para mim', 'Para organizar'],
  eu: ['Eu sirvo', 'Eu organizo'],
};

const HOME: ProtoItem = { label: 'Início', to: '/app', icon: House };

function buildModel(state: string) {
  const isAdmin = state.startsWith('admin');
  const isLeader = state === 'leader';
  const kidsOn = !state.endsWith('-1');
  const manages = isAdmin || isLeader;
  // Order follows the order things must be done.
  const church: ProtoItem[] = [
    ...(isAdmin
      ? [
          {
            label: 'Identidade da igreja',
            to: '/app/church-settings',
            icon: Church,
          },
        ]
      : []),
    ...(manages
      ? [
          { label: 'Ministérios', to: '/app/ministries', icon: Layers },
          { label: 'Pessoas', to: '/app/people', icon: Users },
        ]
      : []),
  ];
  const modules: ProtoModule[] = [
    {
      key: 'scheduling',
      name: 'Escala de voluntários',
      icon: CalendarDays,
      mine: [
        { label: 'Minha escala', to: '/app/my-schedule', icon: CalendarCheck },
        { label: 'Disponibilidade', to: '/app/availability', icon: Clock },
      ],
      manage: [
        ...(isAdmin
          ? [
              {
                label: 'Modelos de evento',
                to: '/app/event-templates',
                icon: LayoutTemplate,
              },
              { label: 'Ciclos', to: '/app/cycles', icon: CalendarRange },
            ]
          : []),
        ...(manages
          ? [{ label: 'Escalas', to: '/app/schedules', icon: ClipboardList }]
          : []),
      ],
    },
    ...(kidsOn
      ? [
          {
            key: 'kids',
            name: 'Kids',
            icon: Baby,
            mine: [{ label: 'Minhas salas', icon: DoorOpen }],
            manage: [
              ...(isAdmin ? [{ label: 'Salas', icon: School }] : []),
              ...(manages ? [{ label: 'Check-in', icon: ScanLine }] : []),
            ],
          },
        ]
      : []),
  ];
  return { church, modules };
}

const items = (list: ProtoItem[]): ProtoNode[] =>
  list.map((item) => ({ kind: 'item' as const, item }));

function buildTree(variant: string, state: string, names: string): ProtoNode[] {
  const { church, modules } = buildModel(state);
  const [mineName, manageName] = NAME_PAIRS[names] ?? NAME_PAIRS.parte;
  const churchGroup: ProtoNode[] = church.length
    ? [
        {
          kind: 'group',
          id: 'church',
          label: 'Igreja',
          level: 1,
          children: items(church),
        },
      ]
    : [];

  if (variant === 'B') {
    const mineMods = modules.filter((mod) => mod.mine.length);
    const manageSections = [
      ...(church.length
        ? [{ key: 'church', name: 'Igreja', list: church }]
        : []),
      ...modules
        .filter((mod) => mod.manage.length)
        .map((mod) => ({ key: mod.key, name: mod.name, list: mod.manage })),
    ];
    // A Module sub-label hides while only one section is in the group.
    const section = (
      prefix: string,
      list: { key: string; name: string; list: ProtoItem[] }[],
    ): ProtoNode[] =>
      list.length === 1
        ? items(list[0].list)
        : list.map(({ key, name, list: entries }) => ({
            kind: 'group',
            id: `${prefix}-${key}`,
            label: name,
            level: 2,
            children: items(entries),
          }));
    return [
      { kind: 'item' as const, item: HOME },
      ...(mineMods.length
        ? [
            {
              kind: 'group',
              id: 'mine',
              label: mineName,
              level: 1,
              children: section(
                'mine',
                mineMods.map((mod) => ({
                  key: mod.key,
                  name: mod.name,
                  list: mod.mine,
                })),
              ),
            } satisfies ProtoNode,
          ]
        : []),
      ...(manageSections.length
        ? [
            {
              kind: 'group',
              id: 'manage',
              label: manageName,
              level: 1,
              children: section('manage', manageSections),
            } satisfies ProtoNode,
          ]
        : []),
    ] as ProtoNode[];
  }

  return [
    { kind: 'item' as const, item: HOME },
    ...churchGroup,
    ...modules.map((mod): ProtoNode => {
      const both = mod.mine.length > 0 && mod.manage.length > 0;
      // With only one side there is nothing to tell apart: no sub-heading.
      const children: ProtoNode[] = !both
        ? items([...mod.mine, ...mod.manage])
        : variant === 'C'
          ? [
              ...items(mod.mine),
              { kind: 'divider', id: `${mod.key}-split` },
              ...items(mod.manage),
            ]
          : [
              // Only the managing side is labelled: your own items lead the Module unlabelled.
              ...items(mod.mine),
              {
                kind: 'group',
                id: `${mod.key}-manage`,
                label: manageName,
                level: 2,
                children: items(mod.manage),
              },
            ];
      return {
        kind: 'group',
        id: mod.key,
        label: mod.name,
        level: 1,
        children,
      };
    }),
  ];
}

const isActive = (pathname: string, item: ProtoItem) =>
  item.to !== undefined &&
  (item.to === '/app'
    ? pathname === '/app'
    : pathname === item.to || pathname.startsWith(`${item.to}/`));

function containsActive(node: ProtoNode, pathname: string): boolean {
  if (node.kind === 'item') return isActive(pathname, node.item);
  if (node.kind === 'divider') return false;
  return node.children.some((child) => containsActive(child, pathname));
}

function collectGroups(
  nodes: ProtoNode[],
): Extract<ProtoNode, { kind: 'group' }>[] {
  return nodes.flatMap((node) =>
    node.kind === 'group' ? [node, ...collectGroups(node.children)] : [],
  );
}

/** Rail: no headings, so a top group starts with a divider and a sub-group with a faint one. */
function flattenForRail(nodes: ProtoNode[]) {
  const out: (
    | { kind: 'item'; item: ProtoItem; context?: string }
    | { kind: 'rule'; strong: boolean }
  )[] = [];
  const rule = (strong: boolean) => {
    const last = out[out.length - 1];
    // No rule first; two in a row merge into the stronger one.
    if (!last) return;
    if (last.kind === 'rule') last.strong ||= strong;
    else out.push({ kind: 'rule', strong });
  };
  const walk = (list: ProtoNode[], context?: string) => {
    for (const node of list) {
      if (node.kind === 'item') out.push({ ...node, context });
      else if (node.kind === 'divider') rule(false);
      else {
        rule(node.level === 1);
        walk(node.children, node.level === 2 ? node.label : undefined);
      }
    }
  };
  walk(nodes);
  return out;
}

const placeholder = () =>
  toast('Kids é só um exemplo neste protótipo, para testar o formato.');

function ItemLink({
  item,
  pathname,
  variant,
  onNavigate,
}: {
  item: ProtoItem;
  pathname: string;
  variant: PrototypeNavProps['variant'];
  onNavigate?: () => void;
}) {
  const active = isActive(pathname, item);
  const Icon = item.icon;
  const content =
    variant === 'drawer' ? (
      <>
        <span
          className={`radius-icon flex h-9 w-9 shrink-0 items-center justify-center ${
            active
              ? 'bg-primary text-primary-foreground'
              : 'bg-background/80 text-muted-foreground'
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
        </span>
        <span>{item.label}</span>
      </>
    ) : (
      <>
        <span
          className={`radius-icon flex size-7 shrink-0 items-center justify-center ${
            active
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-sidebar-foreground/60'
          }`}
        >
          <Icon className="size-4 shrink-0" />
        </span>
        <span className="overflow-hidden whitespace-nowrap">{item.label}</span>
      </>
    );
  const className =
    variant === 'drawer'
      ? `radius-surface flex h-12 w-full items-center gap-3 border px-4 py-3 text-left font-medium text-base transition-colors ${
          active
            ? 'border-primary/15 bg-primary/11 font-semibold text-foreground'
            : 'border-sidebar-border/55 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
        }`
      : `radius-surface flex w-full items-center gap-2.5 px-2 py-1 text-left text-sm transition-colors ${
          active
            ? 'bg-primary/11 font-semibold text-foreground'
            : 'font-medium text-sidebar-foreground/78 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
        }`;
  if (!item.to) {
    return (
      <button type="button" className={className} onClick={placeholder}>
        {content}
      </button>
    );
  }
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      onClick={onNavigate}
      className={className}
    >
      {content}
    </Link>
  );
}

function TreeNodes({
  nodes,
  open,
  toggle,
  pathname,
  variant,
  onNavigate,
}: {
  nodes: ProtoNode[];
  open: Record<string, boolean>;
  toggle: (id: string) => void;
  pathname: string;
  variant: PrototypeNavProps['variant'];
  onNavigate?: () => void;
}) {
  const drawer = variant === 'drawer';
  return (
    <>
      {nodes.map((node) => {
        if (node.kind === 'item') {
          return (
            <li key={node.item.label}>
              <ItemLink
                item={node.item}
                pathname={pathname}
                variant={variant}
                onNavigate={onNavigate}
              />
            </li>
          );
        }
        if (node.kind === 'divider') {
          return (
            <li key={node.id} aria-hidden="true">
              <hr className="mx-3 my-1.5 border-sidebar-border/70 border-dashed" />
            </li>
          );
        }
        const isOpen = open[node.id] ?? true;
        const hidesActive = !isOpen && containsActive(node, pathname);
        const top = node.level === 1;
        const headingId = `nav-${node.id}-heading`;
        const listId = `nav-${node.id}-list`;
        return (
          <li key={node.id} className={top ? 'pt-3' : 'pt-1'}>
            <button
              id={headingId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={listId}
              onClick={() => toggle(node.id)}
              className={`radius-surface flex w-full items-center gap-2 text-left transition-colors hover:text-foreground ${
                top
                  ? // Top level: the one uppercase label, firm.
                    `px-3 font-semibold text-sidebar-foreground/72 uppercase ${drawer ? 'h-11 text-sm tracking-normal' : 'py-1.5 text-xs tracking-wide'}`
                  : // Sub-group: sentence case, lighter, indented to the item text column.
                    `font-normal text-sidebar-foreground/64 ${drawer ? 'h-11 pl-16 text-sm' : 'py-1 pl-[2.875rem] text-xs'}`
              }`}
            >
              <span className="truncate">{node.label}</span>
              {hidesActive ? (
                <span className="flex items-center">
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-primary"
                  />
                  <span className="sr-only">(contém a página atual)</span>
                </span>
              ) : null}
              <ChevronDown
                aria-hidden="true"
                className={`ml-auto size-3.5 shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`}
              />
            </button>
            <ul
              id={listId}
              aria-labelledby={headingId}
              hidden={!isOpen}
              className={
                top
                  ? 'space-y-0.5 pt-0.5'
                  : `space-y-0.5 border-sidebar-border border-l pt-0.5 ${drawer ? 'ml-[2.125rem] pl-2' : 'ml-[1.375rem] pl-1'}`
              }
            >
              <TreeNodes
                nodes={node.children}
                open={open}
                toggle={toggle}
                pathname={pathname}
                variant={variant}
                onNavigate={onNavigate}
              />
            </ul>
          </li>
        );
      })}
    </>
  );
}

export function PrototypeNav({
  pathname,
  variant,
  onNavigate,
}: PrototypeNavProps) {
  const search = useSearch({ strict: false }) as Record<string, unknown>;
  const pick = (key: string, fallback: string) =>
    typeof search[key] === 'string' ? (search[key] as string) : fallback;
  const shape = pick('variant', 'A');
  const state = pick('state', 'leader');
  const names = pick('names', 'parte');
  const tree = buildTree(shape, state, names);
  // Desktop starts all open; the phone drawer opens only the path to the page you are on.
  const initialOpen = () =>
    variant === 'drawer'
      ? Object.fromEntries(
          collectGroups(tree).map((group) => [
            group.id,
            containsActive(group, pathname),
          ]),
        )
      : {};
  const [open, setOpen] = React.useState<Record<string, boolean>>(initialOpen);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset when the shape changes
  React.useEffect(() => setOpen(initialOpen()), [shape, state]);
  const toggle = (id: string) =>
    setOpen((previous) => ({ ...previous, [id]: !(previous[id] ?? true) }));

  if (variant === 'collapsed') {
    return (
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-5">
        {flattenForRail(tree).map((entry, index) =>
          entry.kind === 'rule' ? (
            <hr
              key={`rule-${index}`}
              className={
                entry.strong
                  ? 'mx-1 my-2 border-sidebar-border'
                  : 'mx-3.5 my-1.5 border-sidebar-border/70'
              }
            />
          ) : (
            <Tooltip key={entry.item.label}>
              <TooltipTrigger
                render={
                  entry.item.to ? (
                    <Link
                      to={entry.item.to}
                      aria-label={
                        entry.context
                          ? `${entry.context}: ${entry.item.label}`
                          : entry.item.label
                      }
                      aria-current={
                        isActive(pathname, entry.item) ? 'page' : undefined
                      }
                    />
                  ) : (
                    <button
                      type="button"
                      aria-label={
                        entry.context
                          ? `${entry.context}: ${entry.item.label}`
                          : entry.item.label
                      }
                      onClick={placeholder}
                    />
                  )
                }
                className={`radius-icon mx-auto flex h-10 w-10 shrink-0 items-center justify-center transition-colors ${
                  isActive(pathname, entry.item)
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                }`}
              >
                <entry.item.icon className="h-4.5 w-4.5 shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right">
                {entry.context
                  ? `${entry.context} · ${entry.item.label}`
                  : entry.item.label}
              </TooltipContent>
            </Tooltip>
          ),
        )}
      </nav>
    );
  }

  return (
    <nav
      className={
        variant === 'sidebar'
          ? 'min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-5'
          : 'flex flex-col space-y-1'
      }
    >
      <ul className="space-y-0.5">
        <TreeNodes
          nodes={tree}
          open={open}
          toggle={toggle}
          pathname={pathname}
          variant={variant}
          onNavigate={onNavigate}
        />
      </ul>
    </nav>
  );
}

export function SidebarPrototypeSwitcher() {
  return (
    <PrototypeSwitcher
      variants={VARIANTS}
      states={STATES}
      extras={[{ param: 'names', options: NAMES }]}
    />
  );
}
