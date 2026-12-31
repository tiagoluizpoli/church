import {
  exportFiles,
  exportPerLevels,
} from '@church/domain-rules/schedule-export-per';
import { m } from '@church/i18n/messages';
import { NotFoundError } from '@lunalabs/building-blocks';
import type {
  IScheduleExportReader,
  ScheduleExport,
} from '../../domain/contracts/application/schedule-export-reader';
import type { SchedulingPermissionQuestion } from '../../domain/permissions/scheduling-access';
import {
  scheduleExportDataSchema,
  scheduleExportFileQuerySchema,
  scheduleExportFileSchema,
  scheduleExportParamsSchema,
  scheduleExportPreviewQuerySchema,
  scheduleExportPreviewSchema,
  scheduleExportRangeQuerySchema,
} from '../dtos/schedule-export.dto';
import {
  attachmentDisposition,
  scheduleExportFileName,
  scheduleExportRenderPayload,
} from '../utils/schedule-export-render';
import type {
  ScheduleExportControllerDependencies,
  ScheduleExportFilePart,
  ScheduleExportPartInput,
  ScheduleExportPerLevelsInput,
  ScheduleExportReadInput,
} from './schedule-export-controller.types';
import { registerActiveChurchPreValidation } from '@/modules/core/api/auth/active-church-pre-validation';
import { assertMinistryPermission } from '@/modules/core/api/auth/permission-access';
import type { IActiveChurchResolver } from '@/modules/core/domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '@/modules/core/domain/contracts/application/authority-guard';
import type { SessionGateway } from '@/modules/core/domain/contracts/infrastructure/session-gateway';
import type { FastifyController } from '@/shared/api/contracts/fastify-controller';
import type { FastifyTypedInstance } from '@/shared/api/contracts/fastify-typed-instance.types';
import {
  authErrorResponses,
  errorResponseSchema,
} from '@/shared/api/dtos/error-response.dto';

const CONTENT_TYPE = { pdf: 'application/pdf', png: 'image/png' } as const;

/**
 * What one export file holds: its 1-based `part` of the files the Por
 * arquivo levels make, or every part when no level is Por arquivo. Throws
 * `NotFoundError` past the last file.
 */
function filePart({
  data,
  per,
  part,
}: ScheduleExportPartInput): ScheduleExportFilePart {
  const files = exportFiles({ parts: data.parts, per });
  const file =
    files[part - 1] ??
    (part === 1 ? { parts: data.parts, path: [] } : undefined);
  if (!file) throw new NotFoundError('Export part');
  return { data: { ...data, parts: file.parts }, path: file.path };
}

/** Each Separar level's choice; the query schema already checked they fit. */
function perLevels({ per, split }: ScheduleExportPerLevelsInput) {
  return exportPerLevels({ per, levels: split.length }) ?? [];
}

/**
 * A Ministry's Schedule for one Cycle as export data and files (#1243), for
 * the Ministry's leaders and ChurchAdmins. Files are rendered per request and
 * never stored: they hold people's names.
 */
export class ScheduleExportController implements FastifyController {
  readonly prefix = '/export';

  private readonly scheduleExportReader: IScheduleExportReader;
  private readonly activeChurchResolver: IActiveChurchResolver;
  private readonly sessionGateway: SessionGateway;
  private readonly authorityGuard: IAuthorityGuard<SchedulingPermissionQuestion>;

  constructor({
    scheduleExportReader,
    activeChurchResolver,
    sessionGateway,
    authorityGuard,
  }: ScheduleExportControllerDependencies) {
    this.scheduleExportReader = scheduleExportReader;
    this.activeChurchResolver = activeChurchResolver;
    this.sessionGateway = sessionGateway;
    this.authorityGuard = authorityGuard;
  }

  // named-parameters-ignore: Fastify plugin signature (instance, opts); registered through app.register
  registerRoutes(
    app: FastifyTypedInstance,
    _opts: Record<string, unknown>,
  ): void {
    registerActiveChurchPreValidation({
      app,
      resolver: this.activeChurchResolver,
      sessionGateway: this.sessionGateway,
    });
    const errors = { ...authErrorResponses, 404: errorResponseSchema };
    const rangeErrors = {
      400: errorResponseSchema,
      422: errorResponseSchema,
    };

    app.get(
      '/ministries/:ministryId/cycles/:cycleId/data',
      {
        schema: {
          tags: ['export'],
          operationId: 'getScheduleExportData',
          summary: "A Ministry's Schedule for one Cycle as export data",
          description:
            "The Cycle, or its inclusive `from`/`to` days (an Event belongs by its Church-local start day), as one ordered tree of facts (parts → Events → time blocks → Shifts → Sectors → people), Church-local days and HH:mm times, with the draft, unsent-changes, single Sector/Role and duplicate-name facts. `split` gives the parts in order: `none`, or one or two comma-separated cuts in priority order (`group,sector`), each part of the first cut again by the second and carrying its cuts as `path`, a combination with no services left out; a third cut is 422; Event groups as saved with the catch-all last, Monday-to-Sunday weeks kept inside the range by date, Sectors or Roles alphabetical, each holding only its own spots. Only Events and blocks the Ministry serves; hidden cancelled scopes are left out. Never ready-made text. For the Ministry's leaders and ChurchAdmins; 404 `EXPORT_SCHEDULE_NOT_FOUND` when the Ministry has no Schedule in the Cycle; 400 `INVALID_DATE_RANGE` when `from` is after `to`; 422 `EXPORT_RANGE_OUTSIDE_CYCLE` when either reaches past the Cycle.",
          params: scheduleExportParamsSchema,
          querystring: scheduleExportRangeQuerySchema,
          response: {
            200: scheduleExportDataSchema,
            ...errors,
            ...rangeErrors,
          },
        },
      },
      async (request, reply) => {
        const exported = await this.read({
          request,
          params: request.params,
          range: request.query,
        });
        return reply.send(exported.data);
      },
    );

    app.get(
      '/ministries/:ministryId/cycles/:cycleId/file',
      {
        schema: {
          tags: ['export'],
          operationId: 'getScheduleExportFile',
          summary: "Download a Ministry's Schedule for one Cycle",
          description:
            'The Cycle or its `from`/`to` days in `layout` (`columns`, Datas em colunas, by default, and `rows`, Datas em linhas: 1600×1131 px landscape images; `wall`, Mural de cartões: the same images, one card per service 5 across, a card taller than an image cut by Shift and then Sectors; `phone`, Cartões para celular: 1080 px wide portrait images at most 1600 px tall, one card per service, a card too tall for one image cut by Shift and then by Sectors): as one text PDF whose pages are the images (`pdf`), or its image `page` (`png`). `per` is one choice per `split` level (or one for every level), an inner level never more separate than the one before it: `together` (Juntas, the default) runs the parts of that level on one after another, each under its name (repeated atop an image the part goes on to, never left last on an image), a new image only when the space runs out; `export` (Por imagem) starts each on a fresh image named in its header; `part` (Por arquivo) gives each its own file, the 1-based `part`, with its own count; otherwise "n / total" counts the whole file. Fixed text in the locale-cookie language, named "Escala - <Ministry> - <Cycle>", plus " - Rascunho" on a draft, " - <part>" for a file of the Por arquivo levels ("a · b" for two cuts) and " - parte N de M" when the image is one of several. `page` is 1-based, default 1; the PDF is one file. 404 past the last part or page, so a client reads every file in order until then. Same access, range, split and errors as the data.',
          params: scheduleExportParamsSchema,
          querystring: scheduleExportFileQuerySchema,
          response: {
            200: scheduleExportFileSchema,
            ...errors,
            ...rangeErrors,
          },
        },
      },
      async (request, reply) => {
        const query = request.query;
        const exported = await this.read({
          request,
          params: request.params,
          range: query,
        });
        const { format, layout, per, part, page } = query;
        // The PDF holds every page in its one file.
        if (format === 'pdf' && page > 1)
          throw new NotFoundError('Export file');
        const { locale } = request;
        const levels = perLevels({ per, split: query.split });
        const chosen = filePart({ data: exported.data, per: levels, part });
        const payload = scheduleExportRenderPayload({
          data: chosen.data,
          locale,
          per: levels,
        });
        const suffixes: string[] = [];
        if (format === 'png') {
          const count = await this.scheduleExportReader.countPages({
            exported,
            payload,
            layout,
          });
          if (page > count) throw new NotFoundError('Export file');
          if (count > 1) {
            suffixes.push(
              m.export_file_part(
                { part: String(page), count: String(count) },
                { locale },
              ),
            );
          }
        }
        const file = await this.scheduleExportReader.renderFile({
          exported,
          format,
          page,
          layout,
          payload,
        });
        // Typst writes nothing for a page past the last.
        if (file.byteLength === 0) throw new NotFoundError('Export file');
        const name = `${scheduleExportFileName({ ...chosen, locale, suffixes })}.${format}`;
        return reply
          .type(CONTENT_TYPE[format])
          .header('Content-Disposition', attachmentDisposition({ name }))
          .header('Cache-Control', 'private, no-store')
          .send(Buffer.from(file));
      },
    );

    app.get(
      '/ministries/:ministryId/cycles/:cycleId/preview',
      {
        schema: {
          tags: ['export'],
          operationId: 'getScheduleExportPreview',
          summary: "One SVG page of a Ministry's Schedule export",
          description:
            "As `svg`, image `page` of the file `format`, `layout`, `per` and `part` name, for the Cycle or its `from`/`to` days and `split`, rendered as SVG from the same template and payload as the file; the PDF's pages are the same images. Fixed text in the locale-cookie language. `imageCount` is how many images the file makes, as many as the PDF's pages: the whole export's, or with a Por arquivo level the file `part`'s own. 404 past the last page or part; otherwise the same access, range and errors as the data.",
          params: scheduleExportParamsSchema,
          querystring: scheduleExportPreviewQuerySchema,
          response: {
            200: scheduleExportPreviewSchema,
            ...errors,
            ...rangeErrors,
          },
        },
      },
      async (request, reply) => {
        const query = request.query;
        const exported = await this.read({
          request,
          params: request.params,
          range: query,
        });
        const { layout, per, part, page } = query;
        const { locale } = request;
        const levels = perLevels({ per, split: query.split });
        const { data } = filePart({ data: exported.data, per: levels, part });
        // The PDF's pages are the images: one render serves both.
        const payload = scheduleExportRenderPayload({
          data,
          locale,
          per: levels,
        });
        const [svg, imageCount] = await Promise.all([
          this.scheduleExportReader.renderFile({
            exported,
            format: 'svg',
            page,
            layout,
            payload,
          }),
          this.scheduleExportReader.countPages({ exported, layout, payload }),
        ]);
        // Typst writes nothing for a page past the last.
        if (svg.byteLength === 0) throw new NotFoundError('Preview page');
        return reply.header('Cache-Control', 'private, no-store').send({
          svg: Buffer.from(svg).toString('utf8'),
          imageCount,
        });
      },
    );
  }

  /** The export, once the caller may export the route's Ministry. */
  private async read({
    request,
    params,
    range,
  }: ScheduleExportReadInput): Promise<ScheduleExport> {
    const { ministryId } = params;
    await assertMinistryPermission({
      authorityGuard: this.authorityGuard,
      request,
      permission: 'scheduling:schedules.view',
      ministryId,
    });
    const { from, to, split, names } = range;
    return this.scheduleExportReader.read({
      churchId: request.churchId,
      ministryId,
      cycleId: params.cycleId,
      from,
      to,
      split,
      names,
    });
  }
}
