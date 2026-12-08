// The row-actions standard (DESIGN.md, Lists & Tables), checked on every table a component test renders:
// a row's actions are icon buttons (the eye, then the ⋯ menu), and the record's name is never a link.

/** The text a sighted user reads on an element: its own text, without screen-reader-only parts. */
function visibleText(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('.sr-only')) hidden.remove();
  return copy.textContent?.trim() ?? '';
}

/** Every break of the standard in the tables under `root`, one line each; empty when it holds. */
export function rowActionsViolations(root: ParentNode): string[] {
  const textActions = Array.from(
    root.querySelectorAll('[data-row-actions-cell] :is(a[href], button)'),
  )
    .filter((action) => visibleText(action) !== '')
    .map(
      (action) =>
        `a text ${action.tagName.toLowerCase()} "${visibleText(action)}" in a row's actions: use RowViewAction or RowActionsMenu`,
    );
  const nameLinks = Array.from(
    root.querySelectorAll('[role="rowheader"] a[href]'),
  ).map(
    (link) =>
      `the record's name "${visibleText(link)}" is a link: open it with RowViewAction`,
  );
  return [...textActions, ...nameLinks];
}

/** Fails the test that rendered a table breaking the standard. */
export function assertRowActionsStandard(root: ParentNode): void {
  const violations = rowActionsViolations(root);
  if (violations.length > 0)
    throw new Error(`Row actions standard:\n${violations.join('\n')}`);
}
