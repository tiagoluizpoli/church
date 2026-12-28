import { appConfig } from '@church/app-config';
import { m } from '@church/i18n/messages';
import { useIsFetching, useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { motion } from 'framer-motion';
import {
  Blocks,
  CalendarCheck,
  CalendarRange,
  ChevronDown,
  Church,
  ClipboardList,
  Clock,
  House,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Users,
} from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';
import { useCallerCapabilitiesScope } from '../shared/components/caller-capabilities-scope';
import { useCallerCapabilities } from '../shared/hooks/use-caller-capabilities';
import { ActiveChurchTabSyncGuard } from './active-church-tab-sync-guard';
import { ChurchLogoTile } from './church-logo-tile';
import { ChurchSwitcherMenu } from './church-switcher-menu';
import { CommandPalette } from './command-palette';
import { MobileDrawer } from './mobile-drawer';
import { ModeToggle } from './mode-toggle';
import UserMenu from './user-menu';
import './app-shell-nav.css';
import { readNavMemory, writeNavMemory } from './app-shell-nav-memory';
import type {
  AppShellProps,
  BreadcrumbItemModel,
  BuildNavTreeInput,
  ChurchNameProps,
  DrawerMenuState,
  FoldedOffPathInput,
  GetSelectChurchDestinationInput,
  HoldsCurrentPageInput,
  IsEntryActiveInput,
  IsOpaqueIdSegmentInput,
  NavEntry,
  NavGroupNode,
  NavItemLinkProps,
  NavListProps,
  NavMemory,
  NavModule,
  NavNode,
  NavTreeProps,
  RailSlot,
  RailWalkInput,
  ResolveBreadcrumbLabelInput,
  SplitByManageInput,
  ToggleIdInput,
  UnlistedPage,
  UnlistedPageNameInput,
} from '@/components/app-shell.types';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Pending } from '@/components/ui/pending';
import { Skeleton } from '@/components/ui/skeleton';
import {
  CutTooltip,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { releaseBootOpening } from '@/shared/utils/church-opening';
import { isModuleOff } from '@/shared/utils/module-state';
import { activeChurchApi } from '@/utils/api-instances';

export type { BreadcrumbSegmentOverride } from '@/components/app-shell.types';

const APP_HOME = '/app';

/** A name this short is about as wide as the least a cut one keeps, so it is never cut. */
const UNCUT_NAME_LENGTH = 7;

const HOME_ENTRY: NavEntry = {
  label: () => m.nav_home(),
  to: APP_HOME,
  icon: House,
  isVisible: () => 'somewhere',
};

// The Core: add or retarget a Church entry here. Order is render order.
const CHURCH_TOP_ENTRIES: NavEntry[] = [
  {
    label: () => m.nav_ministries(),
    to: '/app/ministries',
    icon: Layers,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:ministries.view' }),
  },
  {
    label: () => m.nav_people(),
    to: '/app/people',
    icon: Users,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:people.view' }),
  },
];

// The Church's own setup and calendar, whatever Modules are on. Bills before Módulos, last.
const CHURCH_MANAGE_ENTRIES: NavEntry[] = [
  {
    label: () => m.nav_church_identity(),
    to: '/app/church-identity',
    icon: Church,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:church-settings.view' }),
  },
  {
    label: () => m.nav_event_templates(),
    to: '/app/event-templates',
    icon: LayoutTemplate,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:event-templates.view' }),
  },
  {
    label: () => m.nav_cycles(),
    to: '/app/cycles',
    icon: CalendarRange,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:calendar.view' }),
  },
  // Who pays the Church's Bills: the Owner and Finance.
  {
    label: () => m.nav_billing(),
    to: '/app/billing',
    icon: Receipt,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'billing:bills.view' }),
  },
  {
    label: () => m.nav_modules(),
    to: '/app/modules',
    icon: Blocks,
    isVisible: (access) =>
      access.heldAnywhere({ permission: 'core:modules.view' }),
  },
];

// One per Module, in render order; manage items in the order the work happens.
const NAV_MODULES: NavModule[] = [
  {
    id: 'volunteer-scheduling',
    label: () => m.nav_group_volunteer_scheduling(),
    module: 'scheduling',
    mine: [
      {
        label: () => m.nav_my_schedule(),
        to: '/app/my-schedule',
        icon: CalendarCheck,
        isVisible: (access) =>
          access.heldAnywhere({ permission: 'scheduling:own-schedule.view' }),
      },
      {
        label: () => m.nav_availability(),
        to: '/app/availability',
        icon: Clock,
        isVisible: (access) =>
          access.heldAnywhere({
            permission: 'scheduling:own-availability.view',
          }),
      },
    ],
    manage: [
      {
        label: () => m.nav_schedules(),
        to: '/app/schedules',
        icon: ClipboardList,
        isVisible: (access) =>
          access.heldAnywhere({ permission: 'scheduling:schedules.view' }),
      },
    ],
  },
];

// A group with no visible items is not rendered.
function groupOf(group: NavGroupNode): NavGroupNode[] {
  return group.children.length > 0 ? [group] : [];
}

// A group's visible items: the top ones, then the managing ones under Gerenciar.
// With one side only there is nothing to tell apart: no sub-heading.
function splitByManage({
  groupId,
  top,
  manage,
  access,
}: SplitByManageInput): NavNode[] {
  const visible = (entries: NavEntry[]) =>
    entries.filter((entry) => entry.isVisible(access));
  const open = visible(top);
  const managing = visible(manage);
  if (open.length === 0 || managing.length === 0) {
    return [...open, ...managing];
  }
  return [
    ...open,
    {
      id: `${groupId}-manage`,
      label: () => m.nav_group_management(),
      level: 2,
      children: managing,
    },
  ];
}

// The one nav tree: Início, the Core, then one group per Module that is on.
function buildNavTree({ access, modulesOn }: BuildNavTreeInput): NavNode[] {
  return [
    HOME_ENTRY,
    ...groupOf({
      id: 'church',
      label: () => m.nav_group_church(),
      level: 1,
      children: splitByManage({
        groupId: 'church',
        top: CHURCH_TOP_ENTRIES,
        manage: CHURCH_MANAGE_ENTRIES,
        access,
      }),
    }),
    ...NAV_MODULES.filter(
      ({ module }) => !isModuleOff({ module, modulesOn }),
    ).flatMap((module) =>
      groupOf({
        id: module.id,
        label: module.label,
        level: 1,
        children: splitByManage({
          groupId: module.id,
          top: module.mine,
          manage: module.manage,
          access,
        }),
      }),
    ),
  ];
}

const isGroupNode = (node: NavNode): node is NavGroupNode => 'children' in node;

function flattenEntries(nodes: NavNode[]): NavEntry[] {
  return nodes.flatMap((node) =>
    isGroupNode(node) ? flattenEntries(node.children) : [node],
  );
}

function holdsCurrentPage({ group, pathname }: HoldsCurrentPageInput): boolean {
  return flattenEntries(group.children).some((entry) =>
    isEntryActive({ pathname, entry }),
  );
}

// The drawer opens only the path to the current page: every other group folded.
function foldedOffPath({ nodes, pathname }: FoldedOffPathInput): string[] {
  return nodes.flatMap((node) =>
    isGroupNode(node)
      ? [
          ...(holdsCurrentPage({ group: node, pathname }) ? [] : [node.id]),
          ...foldedOffPath({ nodes: node.children, pathname }),
        ]
      : [],
  );
}

// The rail has no headings: a full line before a top-level group, a short one
// before a sub-group. Never a line first, never two stacked.
function flattenForRail(nodes: NavNode[]): RailSlot[] {
  const slots: RailSlot[] = [];
  const walk = ({ nodes: list, subGroup }: RailWalkInput) => {
    for (const node of list) {
      if (!isGroupNode(node)) {
        slots.push({ kind: 'item', entry: node, subGroup });
        continue;
      }
      const last = slots.at(-1);
      if (last?.kind === 'rule') last.strong ||= node.level === 1;
      else if (last) slots.push({ kind: 'rule', strong: node.level === 1 });
      walk({
        nodes: node.children,
        subGroup: node.level === 2 ? node.label() : null,
      });
    }
  };
  walk({ nodes, subGroup: null });
  return slots;
}

/** How long the page must stay without fetches before a switch's cover lifts. */
const SETTLED_AFTER_MS = 150;

const SWITCH_TRIGGER_CLASS =
  'radius-surface transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// The sidebar's collapse toggle reads as one of its rows: a nav row when open, a rail icon when collapsed.
const SIDEBAR_TOGGLE_CLASS =
  'flex items-center text-sidebar-foreground/78 transition-colors hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Pages that light up an entry besides its own path.
const EXTRA_ACTIVE_PATHS: Record<string, string[]> = {};

// Static URL segment -> catalog label. A spec adding a segment adds it here.
const BREADCRUMB_SEGMENT_LABELS: Record<string, () => string> = {
  availability: () => m.nav_availability(),
  notifications: () => m.breadcrumb_notifications(),
  cycles: () => m.nav_cycles(),
  new: () => m.breadcrumb_new(),
  'event-templates': () => m.nav_event_templates(),
  schedules: () => m.nav_schedules(),
  assign: () => m.breadcrumb_assign(),
  volunteer: () => m.breadcrumb_volunteer(),
  'my-schedule': () => m.nav_my_schedule(),
  ministries: () => m.nav_ministries(),
  billing: () => m.nav_billing(),
  modules: () => m.nav_modules(),
  people: () => m.nav_people(),
  invitations: () => m.nav_invitations(),
  'church-identity': () => m.nav_church_identity(),
  ministry: () => m.breadcrumb_ministry(),
  operational: () => m.ministry_tab_structure(),
  members: () => m.ministry_tab_members(),
  sectors: () => m.ministry_tab_sectors(),
  roles: () => m.ministry_tab_roles(),
  settings: () => m.ministry_tab_settings(),
  access: () => m.person_tab_access(),
};

// The router's prefix matching would mark Início current on every child
// route; exact keeps isEntryActive the only source of aria-current (#1424).
const NAV_ACTIVE_OPTIONS = { exact: true };

function isEntryActive({ pathname, entry }: IsEntryActiveInput): boolean {
  if (entry.to === APP_HOME && pathname === APP_HOME) {
    return true;
  }
  const targets = [
    ...(entry.to === APP_HOME ? [] : [entry.to]),
    ...(EXTRA_ACTIVE_PATHS[entry.to] ?? []),
  ];
  return targets.some(
    (target) => pathname === target || pathname.startsWith(`${target}/`),
  );
}

function isOpaqueIdSegment({ segment }: IsOpaqueIdSegmentInput): boolean {
  return /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment);
}

function toBreadcrumbLabel({ segment }: IsOpaqueIdSegmentInput): string {
  const mapped = BREADCRUMB_SEGMENT_LABELS[segment];
  if (mapped) {
    return mapped();
  }
  // Unmapped static segment: visible English on purpose, so the gap shows.
  const normalized = segment.replace(/[-_]/g, ' ');
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function resolveBreadcrumbLabel({
  segment,
  overridesBySegment,
}: ResolveBreadcrumbLabelInput): string | null {
  const override = overridesBySegment.get(segment);
  if (override !== undefined) {
    return override;
  }

  if (isOpaqueIdSegment({ segment })) {
    return null;
  }

  return toBreadcrumbLabel({ segment });
}

function ChurchName({ name }: ChurchNameProps) {
  return name === null ? (
    <Pending label={m.shell_church_loading()}>
      <Skeleton className="h-5 w-28" />
    </Pending>
  ) : (
    <span className="block truncate font-semibold text-base" title={name}>
      {name}
    </span>
  );
}

function getSelectChurchDestination({
  destination,
}: GetSelectChurchDestinationInput): string {
  return `/app/select-church?redirect=${encodeURIComponent(destination)}`;
}

// The drawer opens with the current page's entry in view, however long the menu is.
function revealEntry(link: HTMLAnchorElement | null) {
  link?.scrollIntoView({ block: 'nearest' });
}

function NavItemLink({
  entry,
  pathname,
  variant,
  onNavigate,
}: NavItemLinkProps) {
  const isActive = isEntryActive({ pathname, entry });
  const Icon = entry.icon;
  const label = entry.label();

  if (variant === 'sidebar') {
    return (
      <Link
        to={entry.to}
        activeOptions={NAV_ACTIVE_OPTIONS}
        aria-current={isActive ? 'page' : undefined}
        className={`radius-surface flex items-center gap-2.5 px-2 py-1 text-sm transition-colors ${
          isActive
            ? 'bg-primary/11 font-semibold text-foreground'
            : 'nav-item font-medium text-sidebar-foreground/78 hover:text-sidebar-accent-foreground'
        }`}
      >
        <span
          className={`radius-icon flex size-7 shrink-0 items-center justify-center ${
            isActive
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-sidebar-foreground/60'
          }`}
        >
          <Icon className="size-4 shrink-0" />
        </span>
        <span className="overflow-hidden whitespace-nowrap">{label}</span>
      </Link>
    );
  }

  return (
    <Link
      ref={isActive ? revealEntry : undefined}
      to={entry.to}
      activeOptions={NAV_ACTIVE_OPTIONS}
      aria-current={isActive ? 'page' : undefined}
      onClick={onNavigate}
      className={`radius-surface flex h-12 items-center gap-3 border px-4 py-3 font-medium text-base transition-colors ${
        isActive
          ? 'border-primary/15 bg-primary/11 font-semibold text-foreground'
          : 'border-sidebar-border/55 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
      }`}
    >
      <span
        className={`radius-icon flex h-9 w-9 shrink-0 items-center justify-center ${
          isActive
            ? 'bg-primary text-primary-foreground'
            : 'bg-background/80 text-muted-foreground'
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
      </span>
      <span>{label}</span>
    </Link>
  );
}

// Nested lists, each group's list labelled by its heading.
function NavTree({
  nodes,
  pathname,
  variant,
  folded,
  onToggleGroup,
  onNavigate,
}: NavTreeProps) {
  const drawer = variant === 'drawer';
  return nodes.map((node) => {
    if (!isGroupNode(node)) {
      return (
        <li key={node.to}>
          <NavItemLink
            entry={node}
            pathname={pathname}
            variant={variant}
            onNavigate={onNavigate}
          />
        </li>
      );
    }
    const top = node.level === 1;
    const headingId = `nav-${variant}-${node.id}-heading`;
    const listId = `nav-${variant}-${node.id}-list`;
    const isOpen = !folded.includes(node.id);
    return (
      <li key={node.id} className={top ? 'pt-3' : 'pt-1'}>
        {/* The heading is its group's fold button. */}
        <button
          id={headingId}
          type="button"
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => onToggleGroup(node.id)}
          className={`nav-fold radius-surface flex w-full items-center text-left ${
            top
              ? // The sidebar's only uppercase labels.
                `nav-heading px-3 font-semibold uppercase ${drawer ? 'h-11 text-sm' : 'py-1.5 text-xs tracking-wide'}`
              : // Sentence case, indented to the item text column.
                `nav-subheading font-normal ${drawer ? 'h-11 text-sm' : 'py-1 text-xs'}`
          }`}
        >
          <span className="truncate">{node.label()}</span>
          {!isOpen && holdsCurrentPage({ group: node, pathname }) ? (
            <>
              {/* The space keeps the hint a separate word in the name. */}{' '}
              <span aria-hidden="true" className="nav-dot" />
              <span className="sr-only">{m.nav_contains_current_page()}</span>
            </>
          ) : null}
          <ChevronDown aria-hidden="true" className="nav-chevron size-4" />
        </button>
        <ul
          id={listId}
          hidden={!isOpen}
          aria-labelledby={headingId}
          className={
            top ? 'space-y-0.5 pt-0.5' : 'nav-sublist space-y-0.5 pt-0.5'
          }
        >
          <NavTree
            nodes={node.children}
            pathname={pathname}
            variant={variant}
            folded={folded}
            onToggleGroup={onToggleGroup}
            onNavigate={onNavigate}
          />
        </ul>
      </li>
    );
  });
}

// One render for the desktop sidebar (expanded or icon-only) and the drawer.
function NavList({
  nodes,
  pathname,
  variant,
  folded,
  onToggleGroup,
  onNavigate,
}: NavListProps) {
  if (variant === 'collapsed') {
    return (
      <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-5">
        {flattenForRail(nodes).map((slot, index) => {
          if (slot.kind === 'rule') {
            return (
              <hr
                key={`rule-${index}`}
                className={slot.strong ? 'nav-rule-strong' : 'nav-rule'}
              />
            );
          }
          const { entry, subGroup } = slot;
          const isActive = isEntryActive({ pathname, entry });
          const Icon = entry.icon;
          const label = entry.label();
          return (
            <Tooltip key={entry.to}>
              <TooltipTrigger
                render={
                  <Link
                    to={entry.to}
                    activeOptions={NAV_ACTIVE_OPTIONS}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={subGroup ? `${subGroup}: ${label}` : label}
                    className={`radius-icon mx-auto flex h-10 w-10 shrink-0 items-center justify-center transition-colors ${
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                    }`}
                  />
                }
              >
                <Icon className="nav-rail-icon shrink-0" />
              </TooltipTrigger>
              <TooltipContent side="right">
                {subGroup ? `${subGroup} · ${label}` : label}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    );
  }

  return (
    <nav
      data-nav-variant={variant}
      className={
        variant === 'sidebar'
          ? 'min-h-0 flex-1 overflow-y-auto px-3 py-5'
          : 'flex flex-col'
      }
    >
      <ul className="space-y-0.5">
        <NavTree
          nodes={nodes}
          pathname={pathname}
          variant={variant}
          folded={folded}
          onToggleGroup={onToggleGroup}
          onNavigate={onNavigate}
        />
      </ul>
    </nav>
  );
}

/** Pages outside the menu still name themselves in the phone header. */
const UNLISTED_PAGES: UnlistedPage[] = [
  {
    pattern: /^\/app\/notifications\/?$/,
    name: () => m.notification_inbox_title(),
  },
  { pattern: /^\/app\/no-access\/?$/, name: () => m.no_access_title() },
  { pattern: /^\/app\/invitations\//, name: () => m.shell_invitation_title() },
];

function unlistedPageName({ pathname }: UnlistedPageNameInput): string | null {
  return (
    UNLISTED_PAGES.find(({ pattern }) => pattern.test(pathname))?.name() ?? null
  );
}

export function AppShell({
  children,
  breadcrumbOverrides,
  notificationBell,
  notice,
}: AppShellProps) {
  // Read on first render, so a reload never flashes the other layout.
  const [navMemory, setNavMemory] = React.useState(readNavMemory);
  const isCollapsed = navMemory.collapsed;
  const [isDrawerOpen, setIsDrawerOpen] = React.useState(false);
  // The page the drawer was opened on, and what was folded (true) or unfolded by hand in it.
  const [drawerMenu, setDrawerMenu] = React.useState<DrawerMenuState>({
    pathname: '',
    choices: {},
  });
  // Typed wide: the shipped value is a literal `false`.
  const { commandPalette: paletteEnabled } = appConfig.parked;
  const [isPaletteOpen, setIsPaletteOpen] = React.useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { access, modulesOn } = useCallerCapabilities();
  const navTree = buildNavTree({ access, modulesOn });
  // Worked out on each render: groups that arrive late follow the same rule.
  const drawerFolded = [
    ...foldedOffPath({ nodes: navTree, pathname: drawerMenu.pathname }).filter(
      (id) => !(id in drawerMenu.choices),
    ),
    ...Object.keys(drawerMenu.choices).filter((id) => drawerMenu.choices[id]),
  ];
  const mobileSubtitle =
    flattenEntries(navTree)
      .find((entry) => isEntryActive({ pathname: location.pathname, entry }))
      ?.label() ?? unlistedPageName({ pathname: location.pathname });
  // Same query key as /select-church, so the cache is shared.
  const churchScope = useCallerCapabilitiesScope();
  const { data: churchOptions } = useQuery({
    queryKey: ['active-church', 'options'],
    queryFn: () => activeChurchApi.listActiveChurchOptions(),
  });
  const churches = churchOptions?.churches ?? [];
  // Outside an Active Church (e.g. a Ministry Invitation for someone with no
  // Church Membership yet) there is no Church name to wait for.
  const activeChurch = churchScope
    ? churches.find((church) => church.churchId === churchScope.churchId)
    : undefined;
  const churchName = churchScope
    ? (activeChurch?.name ?? null)
    : appConfig.appName;
  const churchLogoUrl = activeChurch?.logoUrl ?? null;
  // After a switch the reload paints an opening cover; lift it once this
  // Church and the page's first data are on screen (the boot script caps the
  // wait), and say where the User now is.
  const [arrivedIn, setArrivedIn] = React.useState<string | null>(null);
  const isFetching = useIsFetching();
  const hasSettledRef = React.useRef(false);
  React.useEffect(() => {
    if (
      hasSettledRef.current ||
      !churchScope ||
      !churchName ||
      isFetching > 0
    ) {
      return;
    }
    // Queries come in waves: only a lull that lasts counts as settled.
    const timer = window.setTimeout(() => {
      hasSettledRef.current = true;
      const arrival = releaseBootOpening();
      if (!arrival) return;
      setArrivedIn(churchName);
      // A reload mid-switch may have kept the old Church: say so on screen too.
      if (arrival === 'reloaded') {
        toast(m.church_arrived({ churchName }));
      }
    }, SETTLED_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [churchScope, churchName, isFetching]);
  const canSwitchChurch = churches.length >= 2;
  const switchChurchLabel = churchName
    ? m.nav_switch_church_named({ churchName })
    : m.nav_switch_church();
  const selectChurchDestination = getSelectChurchDestination({
    destination: location.href,
  });

  // Listen for CTRL+K / CMD+K globally
  React.useEffect(() => {
    if (!paletteEnabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [paletteEnabled]);

  // Compute breadcrumbs dynamically based on path. `isLast` is tracked
  // against the *raw* path segments, not the filtered array — an opaque
  // trailing id may still resolve to a human label via `breadcrumbOverrides`
  // (supplied by the composition root for whichever feature route is
  // active). When no label is known yet, the hidden-id rule still applies,
  // so the last visible crumb remains a real link rather than being
  // mislabeled as the current page.
  // Crumbs start below `/app`, which is Home.
  const pathSegments = location.pathname.split('/').filter(Boolean).slice(1);
  const overridesBySegment = React.useMemo(
    () =>
      new Map([
        ...(breadcrumbOverrides ?? []).map(
          (override): [string, string | null] => [
            override.segment,
            override.label,
          ],
        ),
      ]),
    [breadcrumbOverrides],
  );
  // A Schedule is Ministry × Cycle; the Ministry has no intermediate page.
  const isSchedulePath = pathSegments[0] === 'schedules';
  // From the Schedule on, the screen switch navigates: these crumbs only say where you are.
  const scheduleScreenCrumb =
    isSchedulePath && pathSegments.length >= 3 && pathSegments[3] !== 'assign'
      ? [
          {
            key: 'schedule-screen',
            label: m.schedule_switch_prepare(),
            to: `${APP_HOME}/${pathSegments.slice(0, 3).join('/')}`,
            isLast: pathSegments.length === 3,
            linked: false,
          },
        ]
      : [];
  // Which entry of a Ministry's Configurações is open is the page's own title to say.
  const isSettingsEntry = (index: number) =>
    pathSegments[0] === 'ministries' && index === 3;
  const breadcrumbs: BreadcrumbItemModel[] = [
    {
      key: APP_HOME,
      label: m.nav_home(),
      to: APP_HOME,
      isLast: pathSegments.length === 0,
      linked: true,
    },
    ...pathSegments.flatMap((segment, index) => {
      if (isSchedulePath && index === 1) return [];
      if (isSettingsEntry(index)) return [];
      const segmentLabel = resolveBreadcrumbLabel({
        segment,
        overridesBySegment,
      });
      const ministrySegment = pathSegments[1];
      const ministryLabel = ministrySegment
        ? overridesBySegment.get(ministrySegment)
        : null;
      const label =
        isSchedulePath && index === 2 && ministryLabel && segmentLabel
          ? `${ministryLabel} · ${segmentLabel}`
          : segmentLabel;

      if (label === null) {
        return [];
      }

      const to = `${APP_HOME}/${pathSegments.slice(0, index + 1).join('/')}`;
      const crumb = {
        key: to,
        label,
        to,
        isLast:
          index === pathSegments.length - 1 ||
          (isSettingsEntry(index + 1) && index === pathSegments.length - 2),
        linked: !(isSchedulePath && index >= 2),
        named: overridesBySegment.has(segment),
      };
      return isSchedulePath && index === 2
        ? [{ ...crumb, isLast: false }, ...scheduleScreenCrumb]
        : [crumb];
    }),
  ];

  const remember = (next: NavMemory) => {
    setNavMemory(next);
    writeNavMemory(next);
  };
  const toggleLabel = isCollapsed
    ? m.nav_expand_sidebar()
    : m.nav_collapse_sidebar();
  const handleToggle = () =>
    remember({ ...navMemory, collapsed: !navMemory.collapsed });
  const toggleId = ({ ids, id }: ToggleIdInput) =>
    ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id];
  const handleToggleGroup = (id: string) =>
    remember({ ...navMemory, folded: toggleId({ ids: navMemory.folded, id }) });
  const handleOpenDrawer = () => {
    setDrawerMenu({ pathname: location.pathname, choices: {} });
    setIsDrawerOpen(true);
  };

  const handleDrawerOpenChange = React.useCallback((open: boolean) => {
    setIsDrawerOpen(open);
  }, []);

  // The lobby lives outside the shell, so a full list leaves the app on purpose.
  const handleShowAllChurches = React.useCallback(() => {
    navigate({ to: selectChurchDestination });
  }, [navigate, selectChurchDestination]);

  return (
    // From md the shell is viewport-tall and <main> is the scroller, so sticky page regions work.
    <div className="flex min-h-screen flex-col bg-background text-foreground md:h-dvh md:min-h-0 md:flex-row">
      {/* 1. Mobile Sticky Top Header */}
      <header
        data-testid="mobile-top-header"
        className="sticky top-0 z-40 flex h-(--app-topbar-h) shrink-0 items-center justify-between border-sidebar-border border-b bg-sidebar/95 px-4 backdrop-blur md:hidden"
      >
        {canSwitchChurch ? (
          <ChurchSwitcherMenu
            churches={churches}
            currentChurchId={churchScope?.churchId ?? null}
            destination={location.href}
            onShowAll={handleShowAllChurches}
            trigger={
              <button
                type="button"
                className={`${SWITCH_TRIGGER_CLASS} -ml-1.5 flex min-h-11 min-w-0 flex-1 items-center gap-3 px-1.5 text-left`}
              />
            }
          >
            <ChurchLogoTile
              name={churchName ?? ''}
              logoUrl={churchLogoUrl}
              size="mobile"
              decorative
            />
            <span className="min-w-0 space-y-0.5">
              <span className="flex min-w-0 items-center gap-1.5">
                <ChurchName name={churchName} />
                <ChevronDown className="size-4 shrink-0 text-foreground/70" />
              </span>
              {mobileSubtitle ? (
                // The page name, not part of what the button does.
                <span
                  className="block text-muted-foreground text-xs"
                  aria-hidden="true"
                >
                  {mobileSubtitle}
                </span>
              ) : null}
              <span className="sr-only">{m.nav_switch_church()}</span>
            </span>
          </ChurchSwitcherMenu>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <ChurchLogoTile
              name={churchName ?? ''}
              logoUrl={churchLogoUrl}
              size="mobile"
            />
            <div className="min-w-0 space-y-0.5">
              <ChurchName name={churchName} />
              {mobileSubtitle ? (
                <span className="block text-muted-foreground text-xs">
                  {mobileSubtitle}
                </span>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {paletteEnabled && (
            <button
              type="button"
              onClick={() => setIsPaletteOpen(true)}
              className="radius-icon flex h-11 w-11 items-center justify-center border border-sidebar-border bg-background/80 p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              aria-label={m.shell_search()}
            >
              <Search className="h-5 w-5" />
            </button>
          )}

          {notificationBell}

          <button
            type="button"
            data-testid="mobile-drawer-trigger"
            onClick={handleOpenDrawer}
            className="radius-icon flex h-11 w-11 items-center justify-center border border-sidebar-border bg-background/80 p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            aria-label={m.nav_open_menu()}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* 2. Desktop Sidebar */}
      <motion.aside
        data-testid="sidebar"
        // Animate a toggle, never the first paint: a page load (such as the
        // reload after a church switch) must not show the sidebar growing.
        initial={false}
        animate={{ width: isCollapsed ? 64 : 240 }}
        transition={{ type: 'spring', stiffness: 300, damping: 30 }}
        className="hidden shrink-0 flex-col overflow-hidden border-sidebar-border border-r bg-sidebar md:flex"
      >
        {/* Sidebar Header: with two or more Churches, the Church opens the switch menu. */}
        <div
          className={`flex h-(--app-topbar-h) shrink-0 items-center border-sidebar-border border-b ${isCollapsed ? 'px-2' : 'px-2.5'}`}
        >
          {canSwitchChurch ? (
            <ChurchSwitcherMenu
              churches={churches}
              currentChurchId={churchScope?.churchId ?? null}
              destination={location.href}
              side={isCollapsed ? 'right' : 'bottom'}
              onShowAll={handleShowAllChurches}
              trigger={
                <button
                  type="button"
                  aria-label={isCollapsed ? switchChurchLabel : undefined}
                  title={isCollapsed ? switchChurchLabel : undefined}
                  className={
                    isCollapsed
                      ? `${SWITCH_TRIGGER_CLASS} mx-auto p-1`
                      : 'group radius-surface flex h-10 w-full min-w-0 items-center gap-2.5 px-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
                  }
                />
              }
            >
              {isCollapsed ? (
                <ChurchLogoTile
                  name={churchName ?? ''}
                  logoUrl={churchLogoUrl}
                  size="collapsed"
                  decorative
                />
              ) : (
                <ChurchLogoTile
                  name={churchName ?? ''}
                  logoUrl={churchLogoUrl}
                  size="chip"
                  decorative
                />
              )}
              {isCollapsed ? null : (
                <>
                  {/* One line, the height of a nav row: the Church you are in. */}
                  <span className="min-w-0 flex-1">
                    {churchName === null ? (
                      <ChurchName name={null} />
                    ) : (
                      // A title with a menu, not a form field: the arrow
                      // follows the name, and hover only darkens it.
                      <span className="flex min-w-0 items-center gap-1">
                        <span
                          className="truncate font-semibold text-sm transition-colors group-hover:text-primary"
                          title={churchName}
                        >
                          {churchName}
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-sidebar-foreground/55 transition-[color,translate] group-hover:translate-y-px group-hover:text-primary group-data-popup-open:rotate-180 motion-reduce:transition-none" />
                      </span>
                    )}
                    <span className="sr-only">{m.nav_switch_church()}</span>
                  </span>
                </>
              )}
            </ChurchSwitcherMenu>
          ) : isCollapsed ? (
            <ChurchLogoTile
              name={churchName ?? ''}
              logoUrl={churchLogoUrl}
              size="collapsed"
              className="mx-auto"
            />
          ) : (
            <div className="flex min-w-0 items-center gap-3 px-1.5">
              <ChurchLogoTile
                name={churchName ?? ''}
                logoUrl={churchLogoUrl}
                size="desktop"
              />
              <div className="min-w-0 space-y-0.5">
                <ChurchName name={churchName} />
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Nav */}
        <TooltipProvider delay={120}>
          <NavList
            nodes={navTree}
            pathname={location.pathname}
            variant={isCollapsed ? 'collapsed' : 'sidebar'}
            folded={navMemory.folded}
            onToggleGroup={handleToggleGroup}
          />
          {/* Sidebar foot: the toggle belongs to the sidebar and keeps one place in both states. */}
          <div
            className={`shrink-0 border-sidebar-border border-t py-3 ${isCollapsed ? 'px-2' : 'px-3'}`}
          >
            {/* One element in both states, so focus stays on it across a toggle. */}
            <Tooltip disabled={!isCollapsed}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    data-testid="sidebar-toggle"
                    onClick={handleToggle}
                    aria-label={isCollapsed ? toggleLabel : undefined}
                    className={
                      isCollapsed
                        ? `${SIDEBAR_TOGGLE_CLASS} radius-icon mx-auto h-10 w-10 justify-center hover:bg-sidebar-accent`
                        : `${SIDEBAR_TOGGLE_CLASS} radius-surface nav-item w-full gap-2.5 px-2 py-1 text-left font-medium text-sm`
                    }
                  />
                }
              >
                {isCollapsed ? (
                  <PanelLeftOpen className="nav-rail-icon shrink-0" />
                ) : (
                  <>
                    <span className="flex size-7 shrink-0 items-center justify-center">
                      <PanelLeftClose className="size-4 shrink-0" />
                    </span>
                    <span className="overflow-hidden whitespace-nowrap">
                      {toggleLabel}
                    </span>
                  </>
                )}
              </TooltipTrigger>
              <TooltipContent side="right">{toggleLabel}</TooltipContent>
            </Tooltip>
          </div>
        </TooltipProvider>
      </motion.aside>

      {/* 3. Main Content Container */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Desktop Topbar */}
        <header
          data-testid="desktop-topbar"
          className="relative hidden h-(--app-topbar-h) shrink-0 items-center justify-between border-border/70 border-b bg-background/92 px-(--workspace-pad-x) backdrop-blur md:flex"
        >
          {/* Breadcrumbs start at the left edge: the sidebar owns its toggle. */}
          <Breadcrumb data-testid="breadcrumbs" className="min-w-0 flex-1">
            <BreadcrumbList className="flex-nowrap text-sm">
              {breadcrumbs.map((crumb, index) => {
                const isLast = crumb.isLast;
                const link = !isLast && crumb.linked;
                const label = crumb.named ? (
                  <span data-cut>{crumb.label}</span>
                ) : (
                  crumb.label
                );
                const item = isLast ? (
                  <BreadcrumbPage className="font-semibold">
                    {label}
                  </BreadcrumbPage>
                ) : link ? (
                  <BreadcrumbLink
                    render={
                      <Link to={crumb.to} activeOptions={{ exact: true }} />
                    }
                  >
                    {label}
                  </BreadcrumbLink>
                ) : (
                  <span className="text-muted-foreground">{label}</span>
                );
                // The floor of a cut name would leave a gap after a shorter one.
                const canCut =
                  crumb.named && crumb.label.length > UNCUT_NAME_LENGTH;
                return (
                  <React.Fragment key={crumb.key}>
                    {index > 0 && <BreadcrumbSeparator />}
                    <BreadcrumbItem className={canCut ? 'min-w-0' : 'shrink-0'}>
                      {crumb.named ? (
                        <CutTooltip
                          content={crumb.label}
                          className={canCut ? 'min-w-12' : undefined}
                          tabbable={!link}
                        >
                          {item}
                        </CutTooltip>
                      ) : (
                        item
                      )}
                    </BreadcrumbItem>
                  </React.Fragment>
                );
              })}
            </BreadcrumbList>
          </Breadcrumb>

          {/* Right side controls */}
          <div className="ml-3 flex shrink-0 items-center gap-2">
            {paletteEnabled && (
              <button
                type="button"
                onClick={() => setIsPaletteOpen(true)}
                className="radius-surface inline-flex h-8 items-center gap-2 border border-border bg-card/88 px-3 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                aria-label={m.shell_search()}
              >
                <Search className="h-4 w-4" />
                <span className="text-sm">{m.shell_search()}</span>
                <span className="hidden rounded-sm border border-border/70 bg-background/90 px-1.5 py-0.5 font-mono text-[0.65rem] text-muted-foreground lg:inline">
                  {/* presentation-text-ignore: keyboard key names, not translatable copy */}
                  Ctrl K
                </span>
              </button>
            )}
            <ModeToggle />
            {notificationBell}
            <UserMenu />
          </div>
        </header>

        {notice}

        {/* Main Content Area. `relative` makes it the containing block of
            absolute descendants (sr-only text), so they can't stretch the
            document and add a second scrollbar. */}
        <main className="relative min-h-0 flex-1 overflow-auto px-(--workspace-pad-x) py-(--workspace-pad-y)">
          <div className="w-full">{children}</div>
        </main>
      </div>

      {/* 5. Mobile Drawer Menu */}
      <MobileDrawer
        open={isDrawerOpen}
        onOpenChange={handleDrawerOpenChange}
        title={m.shell_drawer_title()}
        description={m.shell_drawer_description()}
        footer={
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground text-sm">
              {m.shell_account()}
            </span>
            <UserMenu />
          </div>
        }
      >
        <div className="flex flex-col space-y-4">
          <div className="flex justify-end border-sidebar-border border-b pb-2">
            <ModeToggle className="size-11" />
          </div>

          {canSwitchChurch ? (
            <button
              type="button"
              onClick={() => {
                handleShowAllChurches();
                setIsDrawerOpen(false);
              }}
              className="radius-surface flex h-12 items-center gap-3 border border-sidebar-border/55 px-4 py-3 font-medium text-base text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="radius-icon flex h-9 w-9 shrink-0 items-center justify-center bg-background/80 text-muted-foreground">
                <LayoutGrid className="h-4 w-4 shrink-0" />
              </span>
              {m.nav_church_menu_all()}
            </button>
          ) : null}

          <NavList
            nodes={navTree}
            pathname={location.pathname}
            variant="drawer"
            folded={drawerFolded}
            onToggleGroup={(id) =>
              setDrawerMenu((menu) => ({
                ...menu,
                choices: {
                  ...menu.choices,
                  [id]: !drawerFolded.includes(id),
                },
              }))
            }
            onNavigate={() => setIsDrawerOpen(false)}
          />
        </div>
      </MobileDrawer>

      {/* 6. Command Palette */}
      {paletteEnabled && (
        <CommandPalette open={isPaletteOpen} onOpenChange={setIsPaletteOpen} />
      )}

      <p role="status" className="sr-only">
        {arrivedIn ? m.church_arrived({ churchName: arrivedIn }) : null}
      </p>

      {/* 7. Cross-tab Active Church sync guard */}
      <ActiveChurchTabSyncGuard />
    </div>
  );
}
