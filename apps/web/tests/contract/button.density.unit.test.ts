import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// DESIGN.md, Density: desktop controls are 32px; the 44px `touch` sizes come from
// `FormControlSizeProvider` (phone drawers) or a device check, not a hard-coded size.
const SOURCE_ROOT = join(import.meta.dirname, '../../src');
const TOUCH_SIZES = new Set(['touch', 'icon-touch']);
/** The confirmation's buttons take their size the same way. */
const BUTTONS = new Set(['Button', 'AlertDialogAction', 'AlertDialogCancel']);
/** Volunteer-facing screens, built for a phone first, may fix the 44px size. */
const VOLUNTEER_FACING = [
  /^features\/scheduling\/volunteers\//,
  /^shared\/components\/church-opening-screen\.tsx$/,
  /^routes\/invitations\/church\//,
];
/** A fixed touch size is fine when the desktop sizes it down for a mouse. */
const DESKTOP_SIZE_DOWN = /\bmd:pointer-fine:(?:size|h)-8\b/;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

function attributeText(
  element: ts.JsxOpeningLikeElement,
  name: string,
): string | undefined {
  for (const property of element.attributes.properties) {
    if (!ts.isJsxAttribute(property) || property.name.getText() !== name)
      continue;
    return property.initializer?.getText();
  }
  return undefined;
}

/** Each `<Button>` with a fixed touch size and no desktop size-down, as `path:line`. */
function fixedTouchButtons(path: string, source: string): string[] {
  const file = ts.createSourceFile(
    path,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      BUTTONS.has(node.tagName.getText())
    ) {
      const size = attributeText(node, 'size')?.replace(/^["']|["']$/g, '');
      const className = attributeText(node, 'className') ?? '';
      if (size && TOUCH_SIZES.has(size) && !DESKTOP_SIZE_DOWN.test(className)) {
        const { line } = file.getLineAndCharacterOfPosition(node.getStart());
        found.push(`${path}:${line + 1}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

describe('button density (DESIGN.md, Density)', () => {
  it('finds a fixed touch size, and accepts a desktop size-down', () => {
    expect(
      fixedTouchButtons('x.tsx', '<Button size="touch">Aplicar</Button>'),
    ).toEqual(['x.tsx:1']);
    expect(
      fixedTouchButtons(
        'x.tsx',
        '<AlertDialogAction size="touch">Excluir</AlertDialogAction>',
      ),
    ).toEqual(['x.tsx:1']);
    expect(
      fixedTouchButtons(
        'x.tsx',
        '<Button size="icon-touch" className="md:pointer-fine:size-8" />',
      ),
    ).toEqual([]);
    expect(
      fixedTouchButtons('x.tsx', "<Button size={isTouch ? 'touch' : 'sm'} />"),
    ).toEqual([]);
  });

  it('keeps admin buttons compact on a desktop', () => {
    const offenders = sourceFiles(SOURCE_ROOT).flatMap((path) => {
      const name = relative(SOURCE_ROOT, path);
      if (VOLUNTEER_FACING.some((pattern) => pattern.test(name))) return [];
      return fixedTouchButtons(name, readFileSync(path, 'utf8'));
    });
    expect(
      offenders,
      'leave `size` out (FormControlSizeProvider makes it 44px on a phone) or add `md:pointer-fine:size-8`',
    ).toEqual([]);
  });
});
