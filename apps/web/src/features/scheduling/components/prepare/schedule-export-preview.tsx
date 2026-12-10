import { m } from '@church/i18n/messages';
import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { useEffect, useState } from 'react';
import type {
  ExportLayout,
  ExportPage,
  ExportPreview,
  FileQueryInput,
  PreviewPageProps,
  ReadExportPagesInput,
  ScheduleExportPreviewProps,
  ScheduleExportSettings,
  SplitQueryInput,
} from './schedule-export-preview.types';
import { Spinner } from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import { exportApi } from '@/utils/api-instances';

/** How long the settings rest before the preview follows them. */
export const EXPORT_PREVIEW_PAUSE_MS = 500;

/**
 * The file, its layout and names as a query: Datas em colunas and full names,
 * the server's defaults, left out.
 */
export function fileQuery({ format, layout, names }: FileQueryInput) {
  return {
    format,
    ...(layout === 'columns' ? {} : { layout }),
    ...namesQuery({ names }),
  };
}

/** Nomes as a query: left out for full names, the server's default. */
export function namesQuery({ names }: Pick<FileQueryInput, 'names'>) {
  return names === 'full' ? {} : { names };
}

/** Separar as a query: left out when it keeps one part, the server's default. */
export function splitQuery({ split }: SplitQueryInput) {
  return split.length === 0 ? {} : { split: split.join(',') };
}

export function isNotFound(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 404;
}

/**
 * Every page in order, or every part's pages in turn: the server answers
 * 404 past the last page and past the last part, so both are read until then.
 */
export async function readExportPages({
  byPart,
  read,
}: ReadExportPagesInput): Promise<ExportPage[]> {
  const readPart = async (part?: number) => {
    const pages: ExportPage[] = [];
    for (;;) {
      const number = pages.length + 1;
      try {
        pages.push({ blob: await read({ page: number, part }), part, number });
      } catch (error) {
        if (number > 1 && isNotFound(error)) return pages;
        throw error;
      }
    }
  };
  if (!byPart) return readPart();
  const pages: ExportPage[] = [];
  for (let part = 1; ; part += 1) {
    try {
      pages.push(...(await readPart(part)));
    } catch (error) {
      if (part > 1 && isNotFound(error)) return pages;
      throw error;
    }
  }
}

/**
 * The preview's SVG pages, the PDF's through every part or each part's
 * images, and how many images the export makes. Each page reports the count,
 * so reading stops at the last image; a split's part ends at its 404.
 */
async function readPreviewPages({
  ministryId,
  cycleId,
  format,
  layout,
  names,
  range,
  split,
}: ScheduleExportSettings): Promise<ExportPreview> {
  const byPart = format !== 'pdf' && split.length > 0;
  const pages: ExportPage[] = [];
  let imageCount = Number.POSITIVE_INFINITY;
  let part = byPart ? 1 : undefined;
  let number = 1;
  while (pages.length < imageCount) {
    try {
      const preview = await exportApi.getScheduleExportPreview(
        ministryId,
        cycleId,
        {
          ...fileQuery({ format, layout, names }),
          page: number,
          ...range,
          ...splitQuery({ split }),
          ...(part ? { part } : {}),
        },
      );
      imageCount = preview.imageCount;
      pages.push({
        blob: new Blob([preview.svg], { type: 'image/svg+xml' }),
        part,
        number,
      });
      number += 1;
    } catch (error) {
      // Past a part's last image: the next part starts at its first.
      if (!part || number === 1 || !isNotFound(error)) throw error;
      part += 1;
      number = 1;
    }
  }
  return { pages, imageCount };
}

function PreviewPage({ page, label }: PreviewPageProps) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const objectUrl = URL.createObjectURL(page);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [page]);
  if (!url) return null;
  return (
    <figure className="space-y-1">
      <img
        src={url}
        alt={label}
        className="w-full rounded-md border bg-white"
      />
      <figcaption className="text-end text-sm">
        <a
          href={url}
          target="_blank"
          rel="noopener"
          className="text-primary underline-offset-4 hover:underline"
        >
          {m.export_preview_full_size()}
        </a>
      </figcaption>
    </figure>
  );
}

/**
 * The preview of the settled settings; the dialog waits on it too. Kept
 * while the dialog is open, so a setting already seen needs no request.
 */
export function previewQueryOptions(settings: ScheduleExportSettings) {
  return queryOptions({
    queryKey: ['schedule-export-preview', settings],
    queryFn: () => readPreviewPages(settings),
    placeholderData: keepPreviousData,
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** The server's own render of the file, so the file never differs from it. */
export function ScheduleExportPreview({
  settings,
  partNames,
  outdated = false,
}: ScheduleExportPreviewProps) {
  const preview = useQuery(previewQueryOptions(settings));
  // The last pages stay in place, dimmed, until the new ones arrive: no jump.
  const loading = preview.isPlaceholderData;
  // The arrangement follows the pages on screen, not the layout still loading.
  const [shownLayout, setShownLayout] = useState<ExportLayout>(settings.layout);
  if (
    preview.isSuccess &&
    !preview.isPlaceholderData &&
    shownLayout !== settings.layout
  ) {
    setShownLayout(settings.layout);
  }
  return (
    <section aria-label={m.export_preview_label()} aria-busy={loading}>
      {preview.isPending ? (
        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <Spinner />
          {m.export_preview_loading()}
        </p>
      ) : preview.isError ? (
        <p className="text-destructive text-sm">{m.export_preview_failed()}</p>
      ) : (
        <>
          <div
            className={cn(
              'transition-opacity',
              (outdated || loading) && 'opacity-50',
              // Cards keep a phone's width or more; two fit side by side only on a wide screen.
              shownLayout === 'phone'
                ? 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,34rem),1fr))] items-start gap-4'
                : 'space-y-3',
            )}
          >
            {preview.data.pages.map(({ blob, part, number }, index) => {
              const name = part ? partNames[part - 1] : null;
              const label = name
                ? m.export_preview_part_page({
                    part: name,
                    page: String(number),
                  })
                : m.export_preview_page({ page: String(index + 1) });
              // Keyed by position: a page swaps its image in place, never blanks.
              return <PreviewPage key={index} page={blob} label={label} />;
            })}
          </div>
          {loading ? (
            <p
              role="status"
              className="surface-panel sticky bottom-0 z-10 mt-3 flex w-fit items-center gap-2 px-3 py-1.5 text-muted-foreground text-sm"
            >
              <Spinner />
              {m.export_preview_loading()}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
