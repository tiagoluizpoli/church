import { Radio } from '@base-ui/react/radio';
import { exportDayRange } from '@church/domain-rules/schedule-export-wording';
import { m } from '@church/i18n/messages';
import { now, today } from '@church/time';
import { useQuery } from '@tanstack/react-query';
import { ChevronDownIcon, DownloadIcon, RefreshCwIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DatePickerField } from '@/components/date-picker-field';
import { ResponsiveFormSurface } from '@/components/responsive-form-surface';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import { RadioGroup } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useEventGroups } from '@/features/ministries/ministry-queries';
import { useMinistryRoles } from '@/features/ministries/role-queries';
import type {
  AppliedExport,
  ExportDates,
  ExportGroupProps,
  ExportRange,
  ExportSelectProps,
  FormatChoice,
  ScheduleExportProps,
} from '@/features/scheduling/components/prepare/schedule-export.types';
import { ScheduleExportFooter } from '@/features/scheduling/components/prepare/schedule-export-footer';
import { ScheduleExportGroups } from '@/features/scheduling/components/prepare/schedule-export-groups';
import {
  namesQuery,
  ScheduleExportPreview,
  splitQuery,
} from '@/features/scheduling/components/prepare/schedule-export-preview';
import type {
  ExportLayout,
  ExportNames,
  ExportSplitBy,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import { ScheduleExportSplitPicker } from '@/features/scheduling/components/prepare/schedule-export-split-picker';
import { ScheduleExportWorkbookPreview } from '@/features/scheduling/components/prepare/schedule-export-workbook-preview';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import { useScheduleExportFiles } from '@/features/scheduling/hooks/use-schedule-export-files';
import { useScheduleExportWorkbook } from '@/features/scheduling/hooks/use-schedule-export-workbook';
import { exportPartName } from '@/features/scheduling/utils/export/schedule-export-part-name';
import { useOnlineState } from '@/features/volunteers/hooks/use-online-state';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { requestErrorMessage } from '@/shared/utils/request-error-message';
import { exportApi } from '@/utils/api-instances';
import './schedule-export.css';

/** Layout: how the images and the PDF's pages look, the default first. */
const LAYOUTS = [
  { layout: 'columns', label: m.export_layout_columns },
  { layout: 'rows', label: m.export_layout_rows },
  { layout: 'wall', label: m.export_layout_wall },
  { layout: 'phone', label: m.export_layout_phone },
] as const;

/** Nomes: full names (the default) or first and last name. */
const NAMES = [
  { names: 'full', label: m.export_names_full },
  { names: 'short', label: m.export_names_short },
] as const;

/** Arquivo: images (the default), one PDF of them, or the Excel workbook. */
const FILES = [
  { format: 'png', label: m.export_file_image },
  { format: 'pdf', label: m.export_file_pdf },
  { format: 'xlsx', label: m.export_file_excel },
] as const;

/** Datas: the whole Cycle (the default), from the Church's today, or Escolher. */
const DATES: readonly ExportDates[] = ['whole', 'ahead', 'pick'];

/** Each Layout tile's small drawing: the cells of its outline. */
const GLYPH_CELLS: Record<ExportLayout, readonly number[]> = {
  columns: [1, 2, 3, 4],
  rows: [1, 2, 3, 4],
  wall: [1, 2, 3, 4, 5, 6],
  phone: [1, 2, 3],
};

/** Separar's ways in the list's resting order. */
const SPLITS: readonly ExportSplitBy[] = ['group', 'week', 'sector', 'role'];

/** One setting of the strip: a label over a select of its options. */
function ExportSelect({
  id,
  label,
  value,
  options,
  onChange,
  className,
  disabled = false,
  hint,
}: ExportSelectProps) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <Label id={id}>{label}</Label>
      <Select
        value={value}
        disabled={disabled}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
      >
        <SelectTrigger aria-labelledby={id} className="w-full">
          <SelectValue>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

/**
 * One group of the settings column: a titled set on a computer; on a phone a
 * folded section that shows its current values until opened.
 */
function ExportGroup({ title, summary, folds, children }: ExportGroupProps) {
  if (!folds) {
    return (
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-3 font-semibold text-sm">{title}</legend>
        {children}
      </fieldset>
    );
  }
  return (
    <Collapsible className="rounded-lg border">
      <CollapsibleTrigger className="schedule-export-fold flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm">
        <span className="font-semibold">{title}</span>
        <span className="ml-auto truncate text-muted-foreground">
          {summary}
        </span>
        <ChevronDownIcon className="size-4 shrink-0" />
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-3 px-3 pb-3">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * Exportar: the Schedule in a Layout (Datas em colunas by default, #1508, or
 * Cartões para celular) as images, one PDF of them, or an Excel workbook
 * (Arquivo), under a live preview of the file (#1244), for any Cycle with a
 * Schedule and optionally only some of its dates (#1246). The page is only
 * reachable by the Ministry's leaders and ChurchAdmins. The export data's
 * facts drive the Rascunho, unsent-changes and same-name notices (#1245).
 * The files are prefetched once the preview settles, for Baixar and, on a
 * phone, Compartilhar (#1251). Separar (#1248) splits every file into
 * parts: PDF pages per part, images per part. The Excel workbook (#1252)
 * is built here from the export data, one sheet per part, download only.
 */
export function ScheduleExport({
  ministryId,
  cycleId,
  initialOpen = false,
  onOpened,
  open: controlledOpen,
  onOpenChange,
}: ScheduleExportProps) {
  const [ownOpen, setOwnOpen] = useState(initialOpen);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the first render opens at once
  useEffect(() => {
    if (initialOpen) onOpened?.();
  }, []);
  const [dates, setDates] = useState<ExportDates>('whole');
  // Escolher's days, kept inside the Cycle by the pickers.
  const [picked, setPicked] = useState<ExportRange | null>(null);
  const [layout, setLayout] = useState<ExportLayout>('columns');
  const [format, setFormat] = useState<FormatChoice>('png');
  const [names, setNames] = useState<ExportNames>('full');
  // Never remembered between exports: every opening starts unsplit.
  const [split, setSplit] = useState<ExportSplitBy[]>([]);
  const online = useOnlineState();
  // The surface's own breakpoint: a phone gets the drawer.
  const isMobile = !useMediaQuery(MD_MEDIA_QUERY);
  const { churchTimezone } = useTimezone();
  const { data } = useSchedule({
    ministryId,
    cycleId,
    // The board's route reads it first and keeps it fresh: no second read on mount.
    refetchOnMount: false,
  });
  const groups = useEventGroups({ ministryId });
  const { data: roles } = useMinistryRoles({ ministryId });
  const hasGroups = (groups.data?.groups.length ?? 0) > 0;
  const splits = SPLITS.filter(
    (option) =>
      (option !== 'group' || hasGroups) &&
      (option !== 'role' || (roles?.roles.length ?? 0) > 1),
  );
  const chosenSplit = split.filter((option) => splits.includes(option));
  const ready = open;
  const cycle = data?.cycle;
  const churchToday = today({ instant: now(), timeZone: churchTimezone });
  // De hoje em diante only while the Church's today is inside the Cycle.
  const isCurrent =
    cycle !== undefined &&
    cycle.startDate <= churchToday &&
    churchToday <= cycle.endDate;
  const range: ExportRange | null =
    dates === 'ahead' && isCurrent && cycle
      ? { from: churchToday, to: cycle.endDate }
      : dates === 'pick'
        ? picked
        : null;
  const current: AppliedExport = {
    choice: format,
    settings: {
      ministryId,
      cycleId,
      // The workbook is built here: the server's settings fetch nothing for it.
      format: format === 'xlsx' ? 'png' : format,
      layout,
      // Excel always lists full names.
      names: format === 'xlsx' ? 'full' : names,
      range,
      split: chosenSplit,
    },
  };
  // The server renders only what the leader asked to see: the first preview
  // on opening, then each Atualizar prévia; settings changes alone send nothing.
  const [applied, setApplied] = useState<AppliedExport | null>(null);
  // Each opening starts over at the whole Cycle, unsplit.
  const [wasOpen, setWasOpen] = useState(open);
  const opening = open && !wasOpen;
  if (open !== wasOpen) {
    setWasOpen(open);
    if (opening) {
      setDates('whole');
      setPicked(null);
      setSplit([]);
      setApplied(null);
    }
  }
  const shown = applied ?? current;
  // Set while rendering, so the first preview's requests start with this render.
  // An opening render still holds the last settings: the next one applies.
  if (ready && !applied && !opening) setApplied(current);
  const changing =
    applied !== null && JSON.stringify(applied) !== JSON.stringify(current);
  const query = {
    ...shown.settings.range,
    ...namesQuery({ names: shown.settings.names }),
    ...splitQuery({ split: shown.settings.split }),
  };
  const { data: exported, error: refused } = useQuery({
    queryKey: [
      'schedule-export-data',
      ministryId,
      shown.settings.cycleId,
      query,
    ],
    queryFn: () =>
      Object.keys(query).length > 0
        ? exportApi.getScheduleExportData(
            ministryId,
            shown.settings.cycleId,
            query,
          )
        : exportApi.getScheduleExportData(ministryId, shown.settings.cycleId),
    enabled: ready && applied !== null,
  });
  const isDraft = exported?.isDraft ?? false;
  const partNames = (exported?.parts ?? []).map((part) =>
    exportPartName({ part }),
  );
  const isExcel = shown.choice === 'xlsx';
  const files = useScheduleExportFiles({
    settings: shown.settings,
    enabled: ready && applied !== null && online && !refused && !isExcel,
  });
  const workbook = useScheduleExportWorkbook({
    data: exported,
    enabled: isExcel,
  });
  const exportFiles = isExcel ? workbook.file : files;
  if (!data) return null;
  const span = exportDayRange({
    from: data.cycle.startDate,
    to: data.cycle.endDate,
  });
  const layoutOption = LAYOUTS.find(
    (item) => item.layout === shown.settings.layout,
  );
  const fileOption = FILES.find((item) => item.format === shown.choice);
  return (
    <>
      {controlledOpen === undefined ? (
        <Button
          type="button"
          variant="outline"
          size={isMobile ? 'touch' : 'sm'}
          onClick={() => setOpen(true)}
        >
          <DownloadIcon />
          {m.export_open()}
        </Button>
      ) : null}
      <ResponsiveFormSurface
        open={open}
        onOpenChange={setOpen}
        wide
        fill
        title={m.export_dialog_title()}
        description={m.export_dialog_scope({
          ministry: data.ministry.name,
          cycle: data.cycle.name,
        })}
        footer={
          <ScheduleExportFooter
            format={isExcel ? 'xlsx' : shown.settings.format}
            name={m.export_file_name({
              ministry: data.ministry.name,
              cycle: data.cycle.name,
            })}
            isDraft={isDraft}
            // The file name needs the draft fact, so wait for the data.
            files={
              exported && online && !changing ? exportFiles.data : undefined
            }
            partNames={partNames}
            isFetching={exportFiles.isFetching}
            error={exportFiles.error}
            formatLabel={(isExcel ? fileOption : layoutOption)?.label() ?? ''}
            span={
              shown.settings.range ? exportDayRange(shown.settings.range) : span
            }
            onDone={() => setOpen(false)}
          />
        }
      >
        {/* Settings on the left, the preview on the right; a phone shows the preview first. */}
        <div className="schedule-export-layout">
          <div className="schedule-export-settings">
            <ExportGroup
              title={m.export_group_what()}
              summary={range ? exportDayRange(range) : span}
              folds={isMobile}
            >
              <ExportSelect
                id="schedule-export-dates"
                label={m.export_dates_label()}
                value={dates}
                options={[
                  { value: 'whole', label: m.export_whole_cycle({ span }) },
                  ...(isCurrent
                    ? [{ value: 'ahead', label: m.export_from_today() }]
                    : []),
                  { value: 'pick', label: m.export_pick_dates() },
                ]}
                onChange={(value) => {
                  const next = DATES.find((option) => option === value);
                  if (!next) return;
                  setDates(next);
                  if (next === 'pick')
                    setPicked({
                      from: data.cycle.startDate,
                      to: data.cycle.endDate,
                    });
                }}
              />
              {dates === 'pick' && picked ? (
                <div className="grid grid-cols-2 gap-3">
                  {(['from', 'to'] as const).map((side) => (
                    <div key={side} className="space-y-1">
                      <Label id={`schedule-export-${side}`}>
                        {side === 'from' ? m.export_from() : m.export_to()}
                      </Label>
                      <DatePickerField
                        aria-labelledby={`schedule-export-${side}`}
                        value={picked[side]}
                        onChange={(day) =>
                          setPicked({ ...picked, [side]: day })
                        }
                        minDate={data.cycle.startDate}
                        maxDate={data.cycle.endDate}
                      />
                    </div>
                  ))}
                </div>
              ) : null}
              <ScheduleExportSplitPicker
                options={splits}
                value={chosenSplit}
                onChange={setSplit}
                partCount={exported?.parts.length}
              />
              <ScheduleExportGroups ministryId={ministryId} cycleId={cycleId} />
            </ExportGroup>
            <ExportGroup
              title={m.export_group_look()}
              summary={[
                LAYOUTS.find((option) => option.layout === layout)?.label(),
                NAMES.find((option) => option.names === names)?.label(),
              ].join(' · ')}
              folds={isMobile}
            >
              <div className="space-y-1">
                <Label id="schedule-export-layout">
                  {m.export_layout_label()}
                </Label>
                <RadioGroup
                  aria-labelledby="schedule-export-layout"
                  value={layout}
                  // Excel keeps its own shape: no layout applies.
                  disabled={format === 'xlsx'}
                  onValueChange={(value) => {
                    const option = LAYOUTS.find(
                      (item) => item.layout === value,
                    );
                    if (option) setLayout(option.layout);
                  }}
                  className="schedule-export-tiles"
                >
                  {LAYOUTS.map((option) => (
                    <Radio.Root
                      key={option.layout}
                      value={option.layout}
                      className="schedule-export-tile"
                    >
                      <span
                        aria-hidden
                        className="schedule-export-glyph"
                        data-layout={option.layout}
                      >
                        {GLYPH_CELLS[option.layout].map((cell) => (
                          <i key={cell} />
                        ))}
                      </span>
                      {option.label()}
                    </Radio.Root>
                  ))}
                </RadioGroup>
              </div>
              <ExportSelect
                id="schedule-export-names"
                label={m.export_names_label()}
                value={names}
                options={NAMES.map((option) => ({
                  value: option.names,
                  label: option.label(),
                }))}
                hint={m.export_names_hint()}
                // Excel always lists full names.
                disabled={format === 'xlsx'}
                onChange={(value) => {
                  const option = NAMES.find((item) => item.names === value);
                  if (option) setNames(option.names);
                }}
              />
            </ExportGroup>
            <ExportGroup
              title={m.export_group_send()}
              summary={
                FILES.find((option) => option.format === format)?.label() ?? ''
              }
              folds={isMobile}
            >
              <ExportSelect
                id="schedule-export-file"
                label={m.export_file_label()}
                value={format}
                options={FILES.map((option) => ({
                  value: option.format,
                  label: option.label(),
                }))}
                onChange={(value) => {
                  const option = FILES.find((item) => item.format === value);
                  if (option) setFormat(option.format);
                }}
              />
            </ExportGroup>
          </div>
          <div className="min-w-0 space-y-4">
            {changing ? (
              <div
                role="status"
                className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm"
              >
                <p className="text-muted-foreground">
                  {m.export_preview_outdated()}
                </p>
                <Button
                  type="button"
                  size={isMobile ? 'touch' : 'sm'}
                  onClick={() => setApplied(current)}
                >
                  <RefreshCwIcon />
                  {m.export_preview_refresh()}
                </Button>
              </div>
            ) : null}
            {refused ? (
              <Alert role="alert" variant="destructive">
                <AlertDescription>
                  {requestErrorMessage(refused)}
                </AlertDescription>
              </Alert>
            ) : null}
            {exported?.hasUnsentChanges && !isDraft ? (
              <Alert role="status">
                <AlertDescription>{m.export_unsent_changes()}</AlertDescription>
              </Alert>
            ) : null}
            {exported && exported.duplicateNames.length > 0 ? (
              <Alert role="status">
                <AlertTitle>{m.export_duplicate_names_title()}</AlertTitle>
                <AlertDescription>
                  <ul>
                    {exported.duplicateNames.map((names) => (
                      <li key={names.join('|')} className="whitespace-pre-wrap">
                        {names.join(' · ')}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            {!online ? (
              <p className="text-muted-foreground text-sm">
                {m.export_offline()}
              </p>
            ) : refused || !ready ? null : isExcel ? (
              <ScheduleExportWorkbookPreview sheets={workbook.sheets} />
            ) : (
              <ScheduleExportPreview
                settings={shown.settings}
                partNames={partNames}
                outdated={changing}
              />
            )}
          </div>
        </div>
      </ResponsiveFormSurface>
    </>
  );
}
