import { NotFoundError } from '@church/core';
import { m } from '@church/i18n/messages';
import type { IActiveChurchResolver } from '../../domain/contracts/application/active-church-resolver';
import type { IAuthorityGuard } from '../../domain/contracts/application/authority-guard';
import type {
  IScheduleExportReader,
  ScheduleExport,
} from '../../domain/contracts/application/schedule-export-reader';
import type { SessionGateway } from '../../domain/contracts/infrastructure';
import type { FastifyTypedInstance } from '../../main/fastify/types';
import { registerActiveChurchPreValidation } from '../auth/active-church-pre-validation';
import { assertMinistryManagement } from '../auth/authority-access';
import type { FastifyController } from '../contracts/fastify-controller';
import {
  authErrorResponses,
  errorResponseSchema,
} from '../dtos/error-response.dto';
import { ministryParamsSchema } from '../dtos/id.dto';
import {
  scheduleExportCyclesQuerySchema,
  scheduleExportCyclesSchema,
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
  ScheduleExportReadInput,
} from './schedule-export-controller.types';

const CONTENT_TYPE = { pdf: 'application/pdf', png: 'image/png' } as const;

/**
 * What one file holds: the PDF every part, each starting a fresh page; a
 * PNG only its 1-based part. Throws `NotFoundError` past the last part.
 */
function filePart({
  data,
  format,
  part,
}: ScheduleExportPartInput): ScheduleExportFilePart {
  if (format === 'pdf') return { data };
  const chosen = data.parts[part - 1];
  if (!chosen) throw new NotFoundError('Export part');
  return { data: { ...data, parts: [chosen] }, part: chosen };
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
  private readonly authorityGuard: IAuthorityGuard;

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
    const authorityGuard = this.authorityGuard;
    const errors = { ...authErrorResponses, 404: errorResponseSchema };
    const rangeErrors = {
      400: errorResponseSchema,
      422: errorResponseSchema,
    };

    app.get(
      '/ministries/:ministryId/cycles',
      {
        schema: {
          tags: ['export'],
          operationId: 'listScheduleExportCycles',
          summary: 'The Cycles a Ministry has a Schedule in',
          description:
            "Newest first, for the export's Cycle picker; `isCurrent` marks the one running on the Church's today. `q` keeps the Cycles where every word is found in the name, a date (DD/MM/YYYY or YYYY-MM-DD) or a month covered with its year, in the locale-cookie language, ignoring case and accents. For the Ministry's leaders and ChurchAdmins.",
          params: ministryParamsSchema,
          querystring: scheduleExportCyclesQuerySchema,
          response: { 200: scheduleExportCyclesSchema, ...errors },
        },
      },
      async (request, reply) => {
        const { ministryId } = request.params;
        await assertMinistryManagement({ authorityGuard, request, ministryId });
        const { q } = request.query;
        const cycles = await this.scheduleExportReader.listCycles({
          churchId: request.churchId,
          ministryId,
          q,
          locale: request.locale,
        });
        return reply.send({ cycles });
      },
    );

    app.get(
      '/ministries/:ministryId/cycles/:cycleId/data',
      {
        schema: {
          tags: ['export'],
          operationId: 'getScheduleExportData',
          summary: "A Ministry's Schedule for one Cycle as export data",
          description:
            "The Cycle, or its inclusive `from`/`to` days (an Event belongs by its Church-local start day), as one ordered tree of facts (parts → Events → time blocks → Shifts → Sectors → people), Church-local days and HH:mm times, with the draft, unsent-changes, single Sector/Role and duplicate-name facts. `split` gives the parts in order: `none`, or comma-separated cuts in priority order (`group,sector`), each part cut again by the next and carrying its cuts as `path`; Event groups as saved with the catch-all last, Monday-to-Sunday weeks kept inside the range by date, Sectors or Roles alphabetical, each holding only its own spots. Only Events and blocks the Ministry serves; hidden cancelled scopes are left out. Never ready-made text. For the Ministry's leaders and ChurchAdmins; 404 `EXPORT_SCHEDULE_NOT_FOUND` when the Ministry has no Schedule in the Cycle; 400 `INVALID_DATE_RANGE` when `from` is after `to`; 422 `EXPORT_RANGE_OUTSIDE_CYCLE` when either reaches past the Cycle.",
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
            'The Cycle or its `from`/`to` days in `layout` (`columns`, Datas em colunas, by default, and `rows`, Datas em linhas: 1600×1131 px landscape images; `wall`, Mural de cartões: the same images, one card per service 5 across, a card taller than an image cut by Shift and then Sectors; `phone`, Cartões para celular: 1080 px wide images, cut at most 1600 px tall only between cards): as one text PDF whose pages are the images, every `split` part starting a fresh page named in its header (`pdf`), or one image `page` of the 1-based `part` (`png`). Fixed text in the locale-cookie language, named "Escala - <Ministry> - <Cycle>", plus " - Rascunho" on a draft, " - <part>" for a PNG of a split and " - parte N de M" when the part makes several images. `page` is 1-based, default 1; the PDF is one file. 404 past the last part or page, so a client reads every file in order until then. Same access, range, split and errors as the data.',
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
        const { format, layout, part, page } = query;
        // The PDF holds every page in its one file.
        if (format === 'pdf' && page > 1)
          throw new NotFoundError('Export file');
        const { locale } = request;
        const chosen = filePart({ data: exported.data, format, part });
        const payload = scheduleExportRenderPayload({
          data: chosen.data,
          locale,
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
            'Page `page` of the file `format` and `layout` name, for the Cycle or its `from`/`to` days and `split`, rendered as SVG from the same template and payload as the file: a page of the PDF, its pages running through every part, or image `page` of `part`. Fixed text in the locale-cookie language. 404 past the last page or part; otherwise the same access, range and errors as the data.',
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
        const { format, layout, part, page } = query;
        const { data } = filePart({ data: exported.data, format, part });
        const svg = await this.scheduleExportReader.renderFile({
          exported,
          format: 'svg',
          page,
          layout,
          payload: scheduleExportRenderPayload({
            data,
            locale: request.locale,
          }),
        });
        // Typst writes nothing for a page past the last.
        if (svg.byteLength === 0) throw new NotFoundError('Preview page');
        return reply
          .type('image/svg+xml')
          .header('Cache-Control', 'private, no-store')
          .send(Buffer.from(svg));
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
    await assertMinistryManagement({
      authorityGuard: this.authorityGuard,
      request,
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
