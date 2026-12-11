import { type Coverage, coverageSummary } from '@/coverage';
import type { Report } from '@/report';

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
