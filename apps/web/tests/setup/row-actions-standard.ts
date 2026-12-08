// The row-actions standard (DESIGN.md, Lists & Tables), checked on every table a component test renders:
// a row's actions are icon buttons (the eye, then the ⋯ menu), and the record's name is never a link.

/**
 * The named tables that may show text actions in a row, each with its reason (DESIGN.md, Row actions). A row
 * opts in with `data-row-actions-exception="<name>"`; a name missing here exempts nothing.
 */
export const ROW_TEXT_ACTION_EXCEPTIONS: Readonly<Record<string, string>> = {
  schedules:
    'Escalas: Horários and Montar escala, one click each; no icon reads as either at a glance (#1487 P25)',
};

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
    .filter((action) => {
      const name = action
        .closest('[data-row-actions-exception]')
        ?.getAttribute('data-row-actions-exception');
      return !(name && Object.hasOwn(ROW_TEXT_ACTION_EXCEPTIONS, name));
    })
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
