/**
 * What counts as a production file for browser-journey selection. The affected
 * plan and the journey-map guard share it, so a mapping the plan could never
 * select fails the guard.
 */
export function isProductionSourcePath({
  changedPath,
}: {
  changedPath: string;
}): boolean {
  const isWeb = changedPath.startsWith('apps/web/');
  if (!isWeb && !changedPath.startsWith('apps/server/')) return false;
  // The web page itself and its stylesheets ship too: index.html paints the
  // boot shell, and the CSS lays out every page.
  const isWebPage =
    isWeb &&
    (changedPath === 'apps/web/index.html' ||
      /^apps\/web\/src\/.+\.css$/.test(changedPath));
  if (!/\.tsx?$/.test(changedPath) && !isWebPage) return false;
  if (changedPath.includes('.test.')) return false;
  if (changedPath.includes('/tests/')) return false;

  return true;
}

/**
 * What a JOURNEY_MAP prefix may select: a production file, or a libs/
 * package's source, whose journeys are those of the apps using it. An
 * unmapped libs/ change selects no journey, so only mapped ones run.
 */
export function isJourneyMappablePath({
  changedPath,
}: {
  changedPath: string;
}): boolean {
  if (isProductionSourcePath({ changedPath })) return true;
  return (
    /^libs\/[^/]+\/src\/.+\.tsx?$/.test(changedPath) &&
    !changedPath.includes('.test.')
  );
}
