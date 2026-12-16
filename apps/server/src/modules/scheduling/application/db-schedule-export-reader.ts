import type { TypstRenderer } from '@lunalabs/document-rendering';
import { compareCalendarDays } from '@lunalabs/time';
import type { IScheduleChangeReader } from '../domain/contracts/application/schedule-change-reader';
import type {
  CountScheduleExportPagesInput,
  DbScheduleExportReaderDependencies,
  IScheduleExportReader,
  ReadScheduleExportInput,
  RenderScheduleExportFileInput,
  ScheduleExport,
  ScheduleExportLayout,
  ScheduleExportRenderContext,
  ScheduleExportRenderContextInput,
} from '../domain/contracts/application/schedule-export-reader';
import type { EventGroupRepository } from '../domain/contracts/infrastructure/event-group.repository';
import type { ScheduleExportRepository } from '../domain/contracts/infrastructure/schedule-export.repository';
import {
  ExportRangeOutsideCycleError,
  ExportScheduleNotFoundError,
} from '../domain/errors/schedule-export';
import { accentTextColor } from '@/modules/core/domain/church-settings';
import { InvalidDateRangeError } from '@/modules/core/domain/errors/invalid-date-range';
import { duplicateNames } from '@/modules/scheduling/domain/services/scheduling/schedule-export/duplicate-names';
import {
  buildPart,
  oneOffTitles,
  splitParts,
} from '@/modules/scheduling/domain/services/scheduling/schedule-export/schedule-export-tree';
import { shortNames } from '@/modules/scheduling/domain/services/scheduling/schedule-export/short-names';
import type { UnitOfWork } from '@/shared/domain/contracts/infrastructure/unit-of-work';

const TEMPLATES = {
  columns: 'schedule-columns',
  rows: 'schedule-rows',
  wall: 'schedule-wall',
  phone: 'schedule-phone-cards',
} as const satisfies Record<ScheduleExportLayout, string>;
/** Points per inch, as Typst counts them. */
const POINTS_PER_INCH = 72;
/** What WhatsApp delivers: an image 1600 px on its long side. */
const IMAGE_LONG_SIDE_PX = 1600;
/** An A4 page's long side in points. */
const A4_LONG_SIDE_PT = 841.89;
/** An A4 landscape page (841.89pt) is 1600 px wide and 1131 px tall. */
const LANDSCAPE_PPI = (IMAGE_LONG_SIDE_PX * POINTS_PER_INCH) / A4_LONG_SIDE_PT;
/** The 540pt phone card page is 1080 px wide and at most 1600 px tall. */
const PHONE_PPI = 144;
/** Each layout's PNG resolution. */
const PPI = {
  columns: LANDSCAPE_PPI,
  rows: LANDSCAPE_PPI,
  wall: LANDSCAPE_PPI,
  phone: PHONE_PPI,
} as const satisfies Record<ScheduleExportLayout, number>;

export class DbScheduleExportReader implements IScheduleExportReader {
  private readonly scheduleExportRepository: ScheduleExportRepository;
  private readonly eventGroupRepository: EventGroupRepository;
  private readonly scheduleChangeReader: IScheduleChangeReader;
  private readonly unitOfWork: UnitOfWork;
  private readonly typstRenderer: TypstRenderer;

  constructor({
    scheduleExportRepository,
    eventGroupRepository,
    scheduleChangeReader,
    unitOfWork,
    typstRenderer,
  }: DbScheduleExportReaderDependencies) {
    this.scheduleExportRepository = scheduleExportRepository;
    this.eventGroupRepository = eventGroupRepository;
    this.scheduleChangeReader = scheduleChangeReader;
    this.unitOfWork = unitOfWork;
    this.typstRenderer = typstRenderer;
  }

  renderFile({
    exported,
    payload,
    layout,
    format,
    page,
  }: RenderScheduleExportFileInput): Promise<Uint8Array> {
    return this.typstRenderer.render({
      template: TEMPLATES[layout],
      format,
      page,
      ppi: PPI[layout],
      ...this.renderContext({ exported }),
      payload,
    });
  }

  countPages({
    exported,
    payload,
    layout,
  }: CountScheduleExportPagesInput): Promise<number> {
    return this.typstRenderer.countPages({
      template: TEMPLATES[layout],
      ...this.renderContext({ exported }),
      payload,
    });
  }

  /** What every render of the export embeds besides its payload. */
  private renderContext({
    exported,
  }: ScheduleExportRenderContextInput): ScheduleExportRenderContext {
    const { accentColor, logoKey, changedAt } = exported;
    return {
      creationTimestamp: changedAt,
      assetKeys: logoKey ? { logo: logoKey } : undefined,
      // Bars and time bands carry text on the accent: white or near-black.
      inputs: accentColor
        ? { accent: accentColor, accentText: accentTextColor({ accentColor }) }
        : {},
    };
  }

  async read(input: ReadScheduleExportInput): Promise<ScheduleExport> {
    const { from, to } = input;
    if (from && to && compareCalendarDays({ left: from, right: to }) > 0) {
      throw new InvalidDateRangeError();
    }
    return this.unitOfWork.run(async (tx) => {
      const scope = { ...input, tx };
      const facts = await this.scheduleExportRepository.findSchedule(scope);
      if (!facts) throw new ExportScheduleNotFoundError();
      const { cycleStartDate: startDate, cycleEndDate: endDate } = facts;
      const range = { from: from ?? startDate, to: to ?? endDate };
      if (
        compareCalendarDays({ left: range.from, right: startDate }) < 0 ||
        compareCalendarDays({ left: range.to, right: endDate }) > 0
      ) {
        throw new ExportRangeOutsideCycleError({ startDate, endDate });
      }
      // One transaction connection: its queries run one after another.
      const listed = await this.scheduleExportRepository.listRows({
        ...scope,
        ...range,
        timeZone: facts.timeZone,
      });
      const rows =
        input.names === 'short' ? shortNames({ rows: listed }) : listed;
      const sectorIds =
        await this.scheduleExportRepository.listSectorIds(scope);
      const roleIds = await this.scheduleExportRepository.listRoleIds(scope);
      const changeCount =
        await this.scheduleChangeReader.countScheduleChanges(scope);
      const setup = await this.eventGroupRepository.findSetup(scope);
      const context = {
        paletteIndexBySectorId: new Map(
          sectorIds.map((id, index) => [id, index]),
        ),
        withEmptySpots: !facts.published,
        timeZone: facts.timeZone,
        setup,
        oneOffTitles: oneOffTitles({ rows }),
      };
      const whole = buildPart({ rows, context });
      const parts = splitParts({
        split: input.split ?? [],
        rows,
        context,
        range,
        sectorIds,
        roleIds,
      });
      const { singleSector, singleRole } = whole;
      return {
        data: {
          ministry: { name: facts.ministryName },
          cycle: {
            name: facts.cycleName,
            startDate: facts.cycleStartDate,
            endDate: facts.cycleEndDate,
          },
          range,
          isDraft: !facts.published,
          hasUnsentChanges: changeCount > 0,
          singleSector,
          singleRole,
          duplicateNames: duplicateNames({ rows }),
          parts,
        },
        logoKey: facts.logoKey,
        accentColor: facts.accentColor,
        changedAt: facts.changedAt,
      };
    });
  }
}
