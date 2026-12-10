import {
  addCalendarDays,
  addMilliseconds,
  compareCalendarDays,
  fromDate,
  today,
  toTimeOfDay,
  weekdayIndex,
} from '@church/time';
import type {
  BuildScheduleExportEventsInput,
  BuildScheduleExportPartInput,
  CutRowsInput,
  EventTemplateIdsInput,
  ExportSinglesInput,
  GroupScheduleExportEventsInput,
  GroupServicesInput,
  OneOffTitlesInput,
  PartServicesInput,
  RowCut,
  RowsByInput,
  ScheduleExportSingles,
  SingleValueInput,
  SplitScheduleExportInput,
  SplitStepInput,
  WeekOfInput,
} from './schedule-export-tree.types';
import type {
  ScheduleExportEvent,
  ScheduleExportGroup,
  ScheduleExportPart,
  ScheduleExportRange,
  ScheduleExportSector,
  ScheduleExportService,
  ScheduleExportShift,
  ScheduleExportTimeBlock,
} from '@/domain/contracts/application/schedule-export-reader';
import type { ScheduleExportRow } from '@/domain/contracts/infrastructure/schedule-export.repository';

const DAYS_PER_WEEK = 7;
/** Weeks start on Monday; `weekdayIndex` counts Sunday as 0. */
const MONDAY = 1;

/**
 * Folds the ordered rows into Events → time blocks → Shifts → Sectors →
 * people without sorting, so the SQL order is the export order. A cancelled
 * Event or block keeps no Shifts; a Sector with nobody in it is left out.
 */
function buildEvents({
  rows,
  paletteIndexBySectorId,
  withEmptySpots,
  timeZone,
}: BuildScheduleExportEventsInput): ScheduleExportEvent[] {
  const events: ScheduleExportEvent[] = [];
  let eventId: string | null = null;
  let blockId: string | null = null;
  let shiftId: string | null = null;
  let multiDay = false;
  let block: ScheduleExportTimeBlock | undefined;
  let currentShift: ScheduleExportShift | undefined;
  for (const [index, row] of rows.entries()) {
    if (row.eventId !== eventId) {
      eventId = row.eventId;
      blockId = null;
      const startDay = today({
        instant: fromDate({ date: row.eventStart }),
        timeZone,
      });
      // An Event ending at midnight ends on the day before.
      const endDay = today({
        instant: addMilliseconds({
          instant: fromDate({ date: row.eventEnd }),
          milliseconds: -1,
        }),
        timeZone,
      });
      multiDay = startDay !== endDay;
      events.push({
        startDay,
        endDay,
        title: row.eventTitle,
        cancelled: row.eventCancelled,
        timeBlocks: [],
      });
    }
    const currentEvent = events.at(-1) as ScheduleExportEvent;
    if (currentEvent.cancelled) continue;
    if (row.blockId !== blockId) {
      blockId = row.blockId;
      shiftId = null;
      block = {
        label: row.blockLabel,
        cancelled: row.blockCancelled,
        shifts: [],
      };
      currentEvent.timeBlocks.push(block);
    }
    if (!block || block.cancelled || !row.shiftStart || !row.shiftEnd) continue;
    if (row.shiftId !== shiftId) {
      shiftId = row.shiftId;
      const start = fromDate({ date: row.shiftStart });
      currentShift = {
        label: row.shiftLabel,
        day: multiDay ? today({ instant: start, timeZone }) : null,
        startTime: toTimeOfDay({ instant: start, timeZone }),
        endTime: toTimeOfDay({
          instant: fromDate({ date: row.shiftEnd }),
          timeZone,
        }),
        sectors: [],
      };
      block.shifts.push(currentShift);
    }
    if (!currentShift || !row.sectorId || !row.sectorName || !row.roleName) {
      continue;
    }
    let sector = currentShift.sectors.at(-1);
    if (sector?.name !== row.sectorName) {
      sector = {
        name: row.sectorName,
        paletteIndex: paletteIndexBySectorId.get(row.sectorId) ?? 0,
        people: [],
      };
      currentShift.sectors.push(sector);
    }
    const role = row.roleName;
    if (row.volunteerName !== null) {
      sector.people.push({ name: row.volunteerName, role });
    }
    const lastOfRequirement =
      rows[index + 1]?.requirementId !== row.requirementId;
    if (withEmptySpots && lastOfRequirement) {
      const filled = sector.people.filter(
        (person) => person.role === role && person.name !== null,
      ).length;
      for (let spot = filled; spot < (row.peopleNeeded ?? 0); spot += 1) {
        sector.people.push({ name: null, role });
      }
    }
  }
  for (const event of events) {
    for (const timeBlock of event.timeBlocks) {
      for (const eventShift of timeBlock.shifts) {
        eventShift.sectors = eventShift.sectors.filter(
          (sector: ScheduleExportSector) => sector.people.length > 0,
        );
      }
      timeBlock.shifts = timeBlock.shifts.filter(
        (eventShift) => eventShift.sectors.length > 0,
      );
    }
  }
  return events;
}

/**
 * Sorts the Events into the Ministry's Event groups, keeping date order in
 * each: the groups in their order, then the catch-all with every Event no
 * group's EventTemplate claims. Empty groups are left out; without groups
 * the Events stay one plain list.
 */
function groupEvents({
  events,
  templateIds,
  setup,
}: GroupScheduleExportEventsInput): ScheduleExportGroup[] {
  if (setup.groups.length === 0) {
    return [{ kind: 'list', name: null, events }];
  }
  const groups: ScheduleExportGroup[] = setup.groups.map((group) => ({
    kind: 'group',
    name: group.name,
    events: [],
  }));
  const catchAll: ScheduleExportGroup = {
    kind: 'catchAll',
    name: setup.catchAllName,
    events: [],
  };
  const groupByTemplateId = new Map<string, ScheduleExportGroup>();
  for (const [index, group] of setup.groups.entries()) {
    for (const template of group.templates) {
      groupByTemplateId.set(template.id, groups[index] as ScheduleExportGroup);
    }
  }
  for (const [index, exported] of events.entries()) {
    const templateId = templateIds[index];
    const group = templateId ? groupByTemplateId.get(templateId) : undefined;
    (group ?? catchAll).events.push(exported);
  }
  return [...groups, catchAll].filter((group) => group.events.length > 0);
}

/** Each Event's EventTemplate, in the rows' Event order. */
function eventTemplateIds({ rows }: EventTemplateIdsInput): (string | null)[] {
  const ids: (string | null)[] = [];
  let eventId: string | null = null;
  for (const row of rows) {
    if (row.eventId === eventId) continue;
    eventId = row.eventId;
    ids.push(row.eventTemplateId);
  }
  return ids;
}

/** The one value every entry shares, if there is exactly one. */
function singleValue({ values }: SingleValueInput): string | null {
  const distinct = new Set(values);
  return distinct.size === 1 ? ([...distinct][0] as string) : null;
}

/** The single Sector and the single Role everyone in the Events serves, if any. */
function exportSingles({ events }: ExportSinglesInput): ScheduleExportSingles {
  const sectors = events.flatMap((exported) =>
    exported.timeBlocks.flatMap((block) =>
      block.shifts.flatMap((eventShift) => eventShift.sectors),
    ),
  );
  return {
    singleSector: singleValue({ values: sectors.map((sector) => sector.name) }),
    singleRole: singleValue({
      values: sectors.flatMap((sector) =>
        sector.people.map((person) => person.role),
      ),
    }),
  };
}

/** Titles exactly one Event of the rows has: those Events are one-offs. */
export function oneOffTitles({ rows }: OneOffTitlesInput): Set<string> {
  const eventsByTitle = new Map<string, Set<string>>();
  for (const { eventId, eventTitle } of rows) {
    const eventIds = eventsByTitle.get(eventTitle) ?? new Set<string>();
    eventIds.add(eventId);
    eventsByTitle.set(eventTitle, eventIds);
  }
  return new Set(
    [...eventsByTitle]
      .filter(([, eventIds]) => eventIds.size === 1)
      .map(([title]) => title),
  );
}

/**
 * The Events' services in date and time order, with no Event group on them.
 * Sorted here, not in SQL: a service's place is its Event's start day and its
 * block's first Shift, and a cancelled block, which has no times, keeps its
 * place after the block before it. The sort is stable, so services of one
 * day and time keep the rows' order.
 */
function partServices({
  events,
  oneOffTitles: oneOff,
}: PartServicesInput): ScheduleExportService[] {
  const keyed: [string, ScheduleExportService][] = [];
  for (const exported of events) {
    const { startDay, endDay, title } = exported;
    const base = {
      startDay,
      endDay,
      title,
      oneOff: oneOff.has(title),
      group: null,
      groupStart: false,
    };
    const cancelled = {
      ...base,
      cancelled: true,
      startTime: null,
      endTime: null,
      shifts: [],
    };
    if (exported.cancelled || exported.timeBlocks.length === 0) {
      keyed.push([`${startDay} `, cancelled]);
      continue;
    }
    let key = '';
    for (const { shifts } of exported.timeBlocks) {
      const [first] = shifts;
      const last = shifts.at(-1);
      if (!first || !last) {
        keyed.push([`${startDay} ${key}`, cancelled]);
        continue;
      }
      key = first.startTime;
      keyed.push([
        `${startDay} ${key}`,
        {
          ...base,
          cancelled: false,
          startTime: first.startTime,
          endTime: last.endTime,
          shifts,
        },
      ]);
    }
  }
  return keyed
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, service]) => service);
}

/**
 * The groups' services, group after group in date and time order inside
 * each; a named group's or the catch-all's services carry it, the first one
 * marked as the start of its run.
 */
function groupServices({
  groups,
  oneOffTitles: oneOff,
}: GroupServicesInput): ScheduleExportService[] {
  return groups.flatMap(({ kind, name, events }) => {
    const services = partServices({ events, oneOffTitles: oneOff });
    if (kind === 'list') return services;
    return services.map((service, index) => ({
      ...service,
      group: { kind, name },
      groupStart: index === 0,
    }));
  });
}

/**
 * One part from its rows: its Events, by date one plain list or by group
 * sorted into the Event groups. A Sector or Role cut on its way states that
 * Sector or Role as the part's single one.
 */
export function buildPart({
  rows,
  context,
  path = [],
}: BuildScheduleExportPartInput): ScheduleExportPart {
  const { setup, order, oneOffTitles: oneOff, ...eventsContext } = context;
  const events = buildEvents({ rows, ...eventsContext });
  const last = path.at(-1);
  const singles = exportSingles({ events });
  for (const step of path) {
    if (step.kind === 'sector') singles.singleSector = step.name;
    if (step.kind === 'role') singles.singleRole = step.name;
  }
  const part: Omit<ScheduleExportPart, 'groups' | 'services'> = {
    kind: last?.kind ?? 'all',
    name: last?.name ?? null,
    week: last?.week ?? null,
    path,
    ...singles,
  };
  const byGroup = groupEvents({
    events,
    templateIds: eventTemplateIds({ rows }),
    setup,
  });
  if (order === 'group') {
    return {
      ...part,
      groups: byGroup,
      services: groupServices({ groups: byGroup, oneOffTitles: oneOff }),
    };
  }
  // By date a part cut by Separar por grupo still names its group; its services carry none.
  const cutByGroup = path.some(
    ({ kind }) => kind === 'group' || kind === 'catchAll',
  );
  return {
    ...part,
    groups: cutByGroup ? byGroup : [{ kind: 'list', name: null, events }],
    services: partServices({ events, oneOffTitles: oneOff }),
  };
}

/** The Monday-to-Sunday week holding the day, kept inside the range. */
function weekOf({ day, range }: WeekOfInput): ScheduleExportRange {
  const sinceMonday =
    (weekdayIndex({ day }) - MONDAY + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  const monday = addCalendarDays({ day, days: -sinceMonday });
  const sunday = addCalendarDays({ day: monday, days: DAYS_PER_WEEK - 1 });
  const before = compareCalendarDays({ left: monday, right: range.from }) < 0;
  const after = compareCalendarDays({ left: sunday, right: range.to }) > 0;
  return { from: before ? range.from : monday, to: after ? range.to : sunday };
}

/** The rows under each key, keys in first-seen order; a null key is left out. */
function rowsBy<Key>({
  rows,
  key,
}: RowsByInput<Key>): Map<Key, ScheduleExportRow[]> {
  const byKey = new Map<Key, ScheduleExportRow[]>();
  for (const row of rows) {
    const value = key(row);
    if (value === null) continue;
    const keyed = byKey.get(value);
    if (keyed) keyed.push(row);
    else byKey.set(value, [row]);
  }
  return byKey;
}

/**
 * One cut of the rows, in order: groups as saved with the catch-all last,
 * weeks by date, Sectors and Roles alphabetical. Null when the Ministry has
 * no Event groups to cut by. A Sector or Role cut keeps only its own spots,
 * and a cancelled Event or block where it had one.
 */
function cutRows({
  by,
  rows,
  context,
  range,
  sectorIds,
  roleIds,
}: CutRowsInput): RowCut[] | null {
  if (by === 'group') {
    const { groups, catchAllName } = context.setup;
    if (groups.length === 0) return null;
    const groupByTemplateId = new Map(
      groups.flatMap((group) =>
        group.templates.map((template) => [template.id, group] as const),
      ),
    );
    const groupOf = (row: ScheduleExportRow) =>
      (row.eventTemplateId && groupByTemplateId.get(row.eventTemplateId)) ||
      null;
    const byGroup = rowsBy({ rows, key: groupOf });
    const cuts: RowCut[] = groups.flatMap((group) => {
      const groupRows = byGroup.get(group);
      return groupRows
        ? [
            {
              step: { kind: 'group' as const, name: group.name, week: null },
              rows: groupRows,
            },
          ]
        : [];
    });
    const rest = rows.filter((row) => groupOf(row) === null);
    return rest.length > 0
      ? [
          ...cuts,
          {
            step: { kind: 'catchAll', name: catchAllName, week: null },
            rows: rest,
          },
        ]
      : cuts;
  }
  if (by === 'week') {
    const { timeZone } = context;
    const weekOfRow = (row: ScheduleExportRow) =>
      weekOf({
        day: today({ instant: fromDate({ date: row.eventStart }), timeZone }),
        range,
      });
    const byWeek = rowsBy({ rows, key: (row) => weekOfRow(row).from });
    return [...byWeek.values()].map((weekRows) => ({
      step: {
        kind: 'week',
        name: null,
        week: weekOfRow(weekRows[0] as ScheduleExportRow),
      },
      rows: weekRows,
    }));
  }
  const bySector = by === 'sector';
  const byId = rowsBy({
    rows,
    key: (row) => (bySector ? row.sectorId : row.roleId),
  });
  return (bySector ? sectorIds : roleIds).flatMap((id) => {
    const idRows = byId.get(id);
    const [first] = idRows ?? [];
    if (!idRows || !first) return [];
    const name = bySector ? first.sectorName : first.roleName;
    return [{ step: { kind: by, name, week: null }, rows: idRows }];
  });
}

/**
 * Separar: the parts in order. The rows are cut by the first choice, each
 * cut again by the next one, and so on; a cut by group without Event groups
 * is skipped. No choice: the one whole part.
 */
export function splitParts({
  split,
  rows,
  context,
  range,
  sectorIds,
  roleIds,
}: SplitScheduleExportInput): ScheduleExportPart[] {
  const cut = ({
    rows: partRows,
    path,
    rest,
  }: SplitStepInput): ScheduleExportPart[] => {
    const [by, ...after] = rest;
    if (!by) return [buildPart({ rows: partRows, context, path })];
    const cuts = cutRows({
      by,
      rows: partRows,
      context,
      range,
      sectorIds,
      roleIds,
    });
    if (!cuts) return cut({ rows: partRows, path, rest: after });
    return cuts.flatMap((next) =>
      cut({ rows: next.rows, path: [...path, next.step], rest: after }),
    );
  };
  return cut({ rows, path: [], rest: split });
}
