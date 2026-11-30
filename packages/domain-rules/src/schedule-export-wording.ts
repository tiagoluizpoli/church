/**
 * How a Schedule export words its facts, the same on the server (images and
 * PDF) and in the browser (Excel). Localized words come in as inputs, so the
 * rule stays free of i18n.
 */

export interface ExportPartWeek {
  /** `YYYY-MM-DD`. */
  from: string;
  to: string;
}

export interface ExportPartStepFacts {
  kind: string;
  name: string | null;
  week: ExportPartWeek | null;
}

export interface ExportPartFacts extends ExportPartStepFacts {
  /** Every cut that made the part, in Separar's order; the last is `kind`, `name` and `week`. */
  path?: ExportPartStepFacts[];
}

export interface ExportPartWording {
  /** A week part's name, such as "Semana 02–08 mar". */
  week: (week: ExportPartWeek) => string;
  /** The catch-all Event group's default name, such as "Outros". */
  catchAll: () => string;
}

export interface ExportPartNameInput {
  part: ExportPartFacts;
  wording: ExportPartWording;
}

export interface ExportStepNameInput {
  step: ExportPartStepFacts;
  wording: ExportPartWording;
}

function exportStepName({ step, wording }: ExportStepNameInput): string | null {
  if (step.kind === 'all') return null;
  if (step.week) return wording.week(step.week);
  if (step.kind === 'catchAll' && step.name === null) return wording.catchAll();
  return step.name;
}

/**
 * A split part's name: the group, Sector or Role as written, the week, the
 * catch-all's default name, each cut's joined by " · " ("Domingos · Kids");
 * null for the one part of an unsplit export.
 */
export function exportPartName({
  part,
  wording,
}: ExportPartNameInput): string | null {
  const steps = part.path && part.path.length > 0 ? part.path : [part];
  const names = steps.flatMap((step) => {
    const name = exportStepName({ step, wording });
    return name === null ? [] : [name];
  });
  return names.length > 0 ? names.join(' · ') : null;
}

export interface ExportTimeInput {
  /** `HH:mm`. */
  time: string;
}

export interface ExportTimeParts {
  hours: string;
  minutes: string;
}

/** An `HH:mm` time's parts, as the `export_time` message words them ("10h30"). */
export function exportTimeParts({ time }: ExportTimeInput): ExportTimeParts {
  const [hours = '', minutes = ''] = time.split(':');
  return { hours, minutes };
}

export interface ExportDayRangeInput {
  /** `YYYY-MM-DD`. */
  from: string;
  to: string;
}

/** `01/12/2026 – 31/12/2026`: an inclusive span of two days. */
export function exportDayRange({ from, to }: ExportDayRangeInput): string {
  const day = (value: string) =>
    value.slice(0, 10).split('-').reverse().join('/');
  return `${day(from)} – ${day(to)}`;
}
