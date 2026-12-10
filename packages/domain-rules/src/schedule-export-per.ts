/**
 * How a split Schedule export lays out its parts, one choice per Separar
 * level (spec #1522): `together` (Juntas) runs the level's parts on one
 * after another, `export` (Por imagem / Por página) starts each on a fresh
 * image, `part` (Por arquivo) gives each its own file. An inner level is
 * never more separate than the level it sits in, so the `part` levels come
 * first, then the `export` ones, then the `together` ones.
 */
import type {
  ExportPartFacts,
  ExportPartStepFacts,
} from './schedule-export-wording';

export const EXPORT_PERS = ['together', 'export', 'part'] as const;
export type ExportPer = (typeof EXPORT_PERS)[number];

const RANK: Record<ExportPer, number> = { together: 0, export: 1, part: 2 };

export interface ExportPerLevelsInput {
  /** One choice per level, or one choice for every level. */
  per: readonly ExportPer[];
  /** How many Separar levels the export is cut by. */
  levels: number;
}

/** Each level's choice; null when `per` neither holds one choice nor one per level. */
export function exportPerLevels({
  per,
  levels,
}: ExportPerLevelsInput): ExportPer[] | null {
  if (per.length === 1)
    return Array.from({ length: levels }, () => per[0] as ExportPer);
  return per.length === levels ? [...per] : null;
}

export interface ExportPerInOrderInput {
  per: readonly ExportPer[];
}

/** Whether no level is more separate than the one before it. */
export function exportPerInOrder({ per }: ExportPerInOrderInput): boolean {
  return per.every(
    (choice, i) => i === 0 || RANK[choice] <= RANK[per[i - 1] as ExportPer],
  );
}

export interface ExportPerAllowedInput {
  /** The level before's choice; none for the first level. */
  outer?: ExportPer;
  per: ExportPer;
}

/** Whether a level may take `per` under its outer level's choice. */
export function exportPerAllowed({
  outer,
  per,
}: ExportPerAllowedInput): boolean {
  return outer === undefined || RANK[per] <= RANK[outer];
}

/** A part's cuts, or none unsplit; a part without its path is its one cut, as `exportPartName` reads it. */
function stepsOf(part: ExportPartFacts): ExportPartStepFacts[] {
  if (part.path && part.path.length > 0) return part.path;
  return part.kind === 'all' ? [] : [part];
}

function keyOf(steps: readonly ExportPartStepFacts[]): string {
  return JSON.stringify(
    steps.map(({ kind, name, week }) => [kind, name, week]),
  );
}

interface LeadingInput {
  per: readonly ExportPer[];
  choices: readonly ExportPer[];
}

/** How many leading levels have one of these choices. */
function leading({ per, choices }: LeadingInput): number {
  const at = per.findIndex((choice) => !choices.includes(choice));
  return at === -1 ? per.length : at;
}

export interface ExportFilesInput<Part extends ExportPartFacts> {
  /** In the export's order: parts sharing their outer cuts are consecutive. */
  parts: readonly Part[];
  /** Each level's choice (`exportPerLevels`). */
  per: readonly ExportPer[];
}

export interface ExportFile<Part extends ExportPartFacts> {
  parts: Part[];
  /** The `part` levels' cuts the file is named after; empty for the one file. */
  path: ExportPartStepFacts[];
}

/** The export's files: one per value of its `part` levels, else the one file. */
export function exportFiles<Part extends ExportPartFacts>({
  parts,
  per,
}: ExportFilesInput<Part>): ExportFile<Part>[] {
  const depth = leading({ per, choices: ['part'] });
  const files: ExportFile<Part>[] = [];
  for (const part of parts) {
    const path = stepsOf(part).slice(0, depth);
    const last = files.at(-1);
    if (last && keyOf(last.path) === keyOf(path)) last.parts.push(part);
    else files.push({ parts: [part], path });
  }
  return files;
}

export interface ExportPartPlace {
  /** Starts a fresh image: its `part` or `export` cuts differ from the part before's. */
  fresh: boolean;
  /** The `part` and `export` cuts, named in the image's header. */
  header: ExportPartStepFacts[];
  /** The `together` cuts, named over the part where it runs on. */
  label: ExportPartStepFacts[];
}

/** Where each of one file's parts goes and what names it. */
export function exportPartPlaces({
  parts,
  per,
}: ExportFilesInput<ExportPartFacts>): ExportPartPlace[] {
  const depth = leading({ per, choices: ['part', 'export'] });
  return parts.map((part, i) => {
    const steps = stepsOf(part);
    const header = steps.slice(0, depth);
    const before = parts[i - 1];
    return {
      fresh:
        before !== undefined &&
        keyOf(stepsOf(before).slice(0, depth)) !== keyOf(header),
      header,
      label: steps.slice(depth),
    };
  });
}
