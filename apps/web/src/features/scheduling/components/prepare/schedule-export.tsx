import { Radio } from '@base-ui/react/radio';
import { cycleToday } from '@church/domain-rules/current-cycle';
import { exportPerAllowed } from '@church/domain-rules/schedule-export-per';
import { exportDayRange } from '@church/domain-rules/schedule-export-wording';
import { m } from '@church/i18n/messages';
import { getLocale } from '@church/i18n/runtime';
import { now } from '@lunalabs/time';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDownIcon, DownloadIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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
import type {
  AppliedExport,
  ExportDates,
  ExportGroupProps,
  ExportRange,
  FileCountInput,
  FormatChoice,
  ScheduleExportProps,
} from '@/features/scheduling/components/prepare/schedule-export.types';
import { ScheduleExportFooter } from '@/features/scheduling/components/prepare/schedule-export-footer';
import { ScheduleExportGroups } from '@/features/scheduling/components/prepare/schedule-export-groups';
import { ScheduleExportPartSwitcher } from '@/features/scheduling/components/prepare/schedule-export-part-switcher';
import {
  EXPORT_PREVIEW_PAUSE_MS,
  namesQuery,
  previewQueryOptions,
  ScheduleExportPreview,
  splitQuery,
} from '@/features/scheduling/components/prepare/schedule-export-preview';
import type {
  ExportLayout,
  ExportNames,
  ExportPer,
  ExportSplitBy,
} from '@/features/scheduling/components/prepare/schedule-export-preview.types';
import { ExportSelect } from '@/features/scheduling/components/prepare/schedule-export-select';
import { ScheduleExportSplitPicker } from '@/features/scheduling/components/prepare/schedule-export-split-picker';
import { ScheduleExportWorkbookPreview } from '@/features/scheduling/components/prepare/schedule-export-workbook-preview';
import { useSchedule } from '@/features/scheduling/hooks/use-schedule';
import { useScheduleExportFiles } from '@/features/scheduling/hooks/use-schedule-export-files';
import { useScheduleExportWorkbook } from '@/features/scheduling/hooks/use-schedule-export-workbook';
import { readAllExportParts } from '@/features/scheduling/utils/export/read-all-export-parts';
import { exportFileGroups } from '@/features/scheduling/utils/export/schedule-export-part-name';
import { MD_MEDIA_QUERY, useMediaQuery } from '@/hooks/use-media-query';
import { useOnlineState } from '@/shared/hooks/use-online-state';
import { useTimezone } from '@/shared/hooks/use-timezone';
import { useEventGroups } from '@/shared/queries/ministry-queries';
import { useMinistryRoles } from '@/shared/queries/role-queries';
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

/** Past this many images, the notice suggests the PDF. */
const MANY_IMAGES = 3;

/** What one Arquivo gives: "4 imagens", "1 PDF, 4 páginas" or "1 planilha". */
function fileCount({ format, count }: FileCountInput): string | undefined {
  if (format === 'xlsx') return m.export_count_sheet();
  if (count === undefined) return undefined;
  const value = { count: String(count) };
  if (format === 'pdf') {
    return count === 1
      ? m.export_count_pdf_one()
      : m.export_count_pdf_other(value);
  }
  return count === 1
    ? m.export_count_images_one()
    : m.export_count_images_other(value);
}

/** Arquivo's option: its name, then what it gives once known, "nesta parte" with Por arquivo. */
function fileLabel({ format, count, inPart }: FileCountInput): string {
  const file = FILES.find((option) => option.format === format)?.label() ?? '';
  const gives = fileCount({ format, count });
  if (!gives) return file;
  return m.export_file_option({
    file,
    count: inPart ? m.export_count_in_part({ count: gives }) : gives,
  });
}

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

/**
 * One group of the settings column: a titled set on a computer; on a phone a
 * folded section that shows its current values until opened.
 */
function ExportGroup({ title, summary, folds, children }: ExportGroupProps) {
  if (!folds) {
    return (
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-2 font-semibold text-sm">{title}</legend>
        {children}
      </fieldset>
    );
  }
  return (
    <Collapsible className="rounded-lg border">
      <CollapsibleTrigger className="schedule-export-fold flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left text-sm">
        <span className="shrink-0 font-semibold">{title}</span>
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
 * (Arquivo), under a live preview of the file (#1244) that follows the
 * settings after a pause and reports the image count (#1514), for any Cycle with a
 * Schedule and optionally only some of its dates (#1246). The page is only
 * reachable by the Ministry's leaders and ChurchAdmins. The export data's
 * facts drive the Rascunho, unsent-changes and same-name notices (#1245).
 * The files are prefetched once the preview settles, for Baixar and, on a
 * phone, Compartilhar (#1251). Separar (#1248) cuts the export in up to
 * two levels (#1515): Uma exportação keeps every part in one export, each
 * starting a fresh image; Por arquivo exports the part chosen in the
 * switcher above the preview. The Excel workbook (#1252) is built here from
 * the export data, one sheet per part or, with Por arquivo, the part
 * shown's one sheet, download only.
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
  // Once split, per level: Juntas, Por imagem, or Por arquivo, the dialog
  // showing its 1-based file.
  const [per, setPer] = useState<ExportPer[]>(['together', 'together']);
  const [part, setPart] = useState(1);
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
  // Two levels at most.
  const chosenSplit = split
    .filter((option) => splits.includes(option))
    .slice(0, 2);
  // An inner level never more separate than the one before it.
  const levels = chosenSplit.map((_, i) => per[i] ?? 'together');
  for (const [i, choice] of levels.entries()) {
    const outer = levels[i - 1];
    if (outer && !exportPerAllowed({ outer, per: choice })) levels[i] = outer;
  }
  const perPart = levels[0] === 'part';
  const cycle = data?.cycle;
  // De hoje em diante only while the Church's today is inside the Cycle.
  const churchToday = cycle
    ? cycleToday({ cycle, instant: now(), timeZone: churchTimezone })
    : null;
  const isCurrent = churchToday !== null;
  const range: ExportRange | null =
    dates === 'ahead' && churchToday && cycle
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
      per: levels,
      part: perPart ? part : 1,
    },
  };
  // The server renders the settings once they rest for the pause: no request
  // per click. The first preview starts on opening.
  const [shown, setShown] = useState<AppliedExport | null>(null);
  // Each opening starts over at the whole Cycle, unsplit.
  const [wasOpen, setWasOpen] = useState(open);
  const opening = open && !wasOpen;
  if (open !== wasOpen) {
    setWasOpen(open);
    if (opening) {
      setDates('whole');
      setPicked(null);
      setSplit([]);
      setPer(['together', 'together']);
      setPart(1);
      setShown(null);
    }
  }
  const queryClient = useQueryClient();
  const currentKey = JSON.stringify(current);
  const changing = shown !== null && JSON.stringify(shown) !== currentKey;
  // An opening render still holds the last settings: the next one applies.
  // A setting already previewed shows at once from the browser's renders.
  if (
    open &&
    !opening &&
    (shown === null ||
      (changing &&
        queryClient.getQueryData(
          previewQueryOptions(current.settings).queryKey,
        ) !== undefined))
  ) {
    setShown(current);
  }
  const latest = useRef(current);
  latest.current = current;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the key stands for the settings
  useEffect(() => {
    if (!changing) return;
    const timer = setTimeout(
      () => setShown(latest.current),
      EXPORT_PREVIEW_PAUSE_MS,
    );
    return () => clearTimeout(timer);
  }, [currentKey, changing]);
  // The renders are kept only while the dialog is open: the next opening
  // reads the Schedule as it is then.
  useEffect(() => {
    if (open) return;
    queryClient.invalidateQueries({
      predicate: ({ queryKey: [key] }) =>
        typeof key === 'string' && key.startsWith('schedule-export-'),
      refetchType: 'none',
    });
  }, [open, queryClient]);
  const settled = shown ?? current;
  const query = {
    ...settled.settings.range,
    ...namesQuery({ names: settled.settings.names }),
    ...splitQuery({ split: settled.settings.split }),
  };
  const { data: exported, error: refused } = useQuery({
    queryKey: [
      'schedule-export-data',
      ministryId,
      settled.settings.cycleId,
      query,
    ],
    queryFn: () =>
      Object.keys(query).length > 0
        ? exportApi.getScheduleExportData(
            ministryId,
            settled.settings.cycleId,
            query,
          )
        : exportApi.getScheduleExportData(ministryId, settled.settings.cycleId),
    enabled: open && shown !== null,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const isDraft = exported?.isDraft ?? false;
  const parts = exported?.parts ?? [];
  // Por arquivo's files, for the switcher, and as the settled settings make them.
  const partNames = exportFileGroups({ parts, per: levels }).map(
    (file) => file.name,
  );
  // A split that makes fewer files starts over at the first.
  if (perPart && exported && part > partNames.length) setPart(1);
  const settledPerPart = settled.settings.per[0] === 'part';
  const settledPart = settled.settings.part;
  const settledFileGroups = exportFileGroups({
    parts,
    per: settled.settings.per,
  });
  const shownFile = settledPerPart
    ? settledFileGroups[settledPart - 1]
    : undefined;
  const shownPartName = shownFile?.name ?? null;
  const isExcel = settled.choice === 'xlsx';
  const files = useScheduleExportFiles({
    settings: settled.settings,
    enabled: open && shown !== null && online && !refused && !isExcel,
  });
  // Excel's settings render nothing, but a count already read still shows.
  const preview = useQuery({
    ...previewQueryOptions(settled.settings),
    enabled: open && shown !== null && online && !refused && !isExcel,
  });
  // Only the count of the settings on screen: none while they change.
  const imageCount =
    changing || preview.isPlaceholderData
      ? undefined
      : preview.data?.imageCount;
  // Por arquivo: a workbook of the file shown, a sheet per part in it.
  const workbook = useScheduleExportWorkbook({
    data:
      exported && shownFile
        ? { ...exported, parts: shownFile.parts }
        : exported,
    enabled: isExcel,
  });
  const exportFiles = isExcel ? workbook.file : files;
  if (!data) return null;
  const fileName = m.export_file_name({
    ministry: data.ministry.name,
    cycle: data.cycle.name,
  });
  const downloadFormat = isExcel ? 'xlsx' : settled.settings.format;
  // Baixar todas as partes, with Por arquivo: every part as it downloads alone.
  const readAllParts =
    settledPerPart && exported
      ? () =>
          readAllExportParts({
            queryClient,
            settings: settled.settings,
            format: downloadFormat,
            data: exported,
            partNames: settledFileGroups.map((file) => file.name),
            name: fileName,
            locale: getLocale(),
          })
      : null;
  const span = exportDayRange({
    from: data.cycle.startDate,
    to: data.cycle.endDate,
  });
  const layoutOption = LAYOUTS.find(
    (item) => item.layout === settled.settings.layout,
  );
  const fileOption = FILES.find((item) => item.format === settled.choice);
  const settledFiles = changing
    ? undefined
    : fileCount({ format: settled.choice, count: imageCount });
  const summaryFiles =
    settledFiles && shownPartName
      ? m.export_summary_part({ files: settledFiles, part: shownPartName })
      : settledFiles;
  const settledSpan = settled.settings.range
    ? exportDayRange(settled.settings.range)
    : m.export_whole_cycle({ span });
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
            format={downloadFormat}
            name={fileName}
            isDraft={isDraft}
            // The file name needs the draft fact, so wait for the data.
            files={
              exported && online && !changing ? exportFiles.data : undefined
            }
            partName={shownPartName}
            readAllParts={readAllParts}
            isMobile={isMobile}
            isFetching={exportFiles.isFetching}
            error={exportFiles.error}
            summary={
              summaryFiles
                ? m.export_summary({
                    files: summaryFiles,
                    format:
                      (isExcel ? fileOption : layoutOption)?.label() ?? '',
                    span: settledSpan,
                  })
                : undefined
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
                onChange={(next) => {
                  setSplit(next);
                  setPart(1);
                }}
                partCount={exported?.parts.length}
                per={levels}
                onPerChange={({ level, per: choice }) => {
                  const next = [...levels];
                  next[level] = choice;
                  setPer(next);
                  setPart(1);
                }}
                pdf={format === 'pdf'}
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
                hint={names === 'short' ? m.export_names_hint() : undefined}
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
              summary={fileLabel({
                format,
                count: imageCount,
                inPart: perPart,
              })}
              folds={isMobile}
            >
              <ExportSelect
                id="schedule-export-file"
                label={m.export_file_label()}
                value={format}
                options={FILES.map((option) => ({
                  value: option.format,
                  label: fileLabel({
                    format: option.format,
                    count: imageCount,
                    inPart: perPart,
                  }),
                }))}
                onChange={(value) => {
                  const option = FILES.find((item) => item.format === value);
                  if (option) setFormat(option.format);
                }}
              />
            </ExportGroup>
          </div>
          <div className="min-w-0 space-y-4">
            {perPart && partNames.length > 0 ? (
              <ScheduleExportPartSwitcher
                names={partNames}
                value={Math.min(part, partNames.length)}
                onChange={setPart}
              />
            ) : null}
            {format === 'png' &&
            imageCount !== undefined &&
            imageCount > MANY_IMAGES ? (
              <Alert role="status">
                <AlertDescription className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  {m.export_many_images({ count: String(imageCount) })}
                  <Button
                    type="button"
                    variant="outline"
                    size={isMobile ? 'touch' : 'sm'}
                    onClick={() => setFormat('pdf')}
                  >
                    {m.export_use_pdf()}
                  </Button>
                </AlertDescription>
              </Alert>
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
            ) : refused || !open ? null : isExcel ? (
              <ScheduleExportWorkbookPreview sheets={workbook.sheets} />
            ) : (
              <ScheduleExportPreview
                settings={settled.settings}
                partName={shownPartName}
                outdated={changing}
              />
            )}
          </div>
        </div>
      </ResponsiveFormSurface>
    </>
  );
}
