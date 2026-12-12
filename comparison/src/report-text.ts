import { type Coverage, coverageSummary } from '@/coverage';
import type { Report } from '@/report';
import type { Unit } from '@/unit';

/** The report's summary lines, shared by report.md and the PR comment. */

/** Units, screens and journey steps compared, and what needs a look. */
export function countsLine(report: Report): string {
  const { counts } = report;
  const journeys =
    counts.journeys === undefined
      ? ''
      : `, ${counts.journeys} journeys (${counts.steps ?? 0} steps)`;
  return `${counts.units} units, ${counts.screens} screens compared, ${counts.same} the same${journeys}; ${report.unexplained.length} unexplained, ${report.explained.length} explained.`;
}

export function journeysSection(report: Report): string[] {
  const { journeys } = report;
  if (!journeys) return [];
  const fallback = journeys.fallback
    ? ` Every journey runs: ${journeys.fallback}.`
    : '';
  return [
    '',
    `Journeys (${journeys.mode}): ${journeys.selected.length} selected.${fallback}`,
  ];
}

/** The coverage check's line, and its errors (and gaps when they fail). */
export function coverageLines(coverage: Coverage): string[] {
  const failing = coverage.strict ? coverage.gaps : [];
  return [
    `Coverage ${coverage.pass ? 'passes' : 'fails'}: ${coverageSummary(coverage)}.`,
    ...coverage.errors.map((error) => `- ${error}`),
    ...failing.map((gap) => `- no journey: \`${gap}\``),
  ];
}

export function coverageSection(report: Report): string[] {
  return report.coverage ? ['', ...coverageLines(report.coverage)] : [];
}

/** Each capture that never settled, in words: compared anyway, never a failure. */
export function unstableCaptures(units: Unit[]): string[] {
  const sides = (unstable: string[]) => `(${unstable.join(' and ')})`;
  return units.flatMap((unit) => {
    if (unit.lane === 'screens') {
      const where = `${unit.persona} · ${unit.viewport}`;
      return unit.results.flatMap(({ route, unstable }) =>
        unstable ? [`\`${route}\` · ${where} ${sides(unstable)}`] : [],
      );
    }
    const journey = `\`journey:${unit.journey}\``;
    return unit.steps.flatMap(({ index, name, unstable }) =>
      unstable
        ? [`${journey} · step ${index} “${name}” ${sides(unstable)}`]
        : [],
    );
  });
}

/** Most unstable captures the PR comment lists; report.md lists them all. */
export const UNSTABLE_SHOWN = 10;

/** The captures that never settled, when there are any. */
export function unstableSection(
  report: Report,
  limit = Number.POSITIVE_INFINITY,
): string[] {
  const unstable = report.unstable ?? [];
  if (unstable.length === 0) return [];
  const shown = unstable.slice(0, limit);
  const more = unstable.length - shown.length;
  return [
    '',
    `Unstable captures (never settled; compared anyway, not a failure): ${unstable.length}.`,
    ...shown.map((capture) => `- ${capture}`),
    ...(more > 0 ? [`- and ${more} more (report.md lists them all)`] : []),
  ];
}
