import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { badgeVariants } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';

const AA_TEXT = 4.5;
const css = readFileSync(
  path.resolve(import.meta.dirname, '../../../src/first-paint.css'),
  'utf8',
);
const themes = {
  light: css.slice(css.indexOf(':root')),
  dark: css.slice(css.indexOf('.dark {')),
};
type Theme = keyof typeof themes;
type Rgb = [number, number, number];

/** A token's color as gamma-encoded sRGB, which is what browsers blend. */
function token(theme: Theme, name: string): Rgb {
  const value = new RegExp(`--${name}: oklch\\(([^)]+)\\)`).exec(themes[theme]);
  const [L = 0, chroma = 0, hue = 0] = (value?.[1] ?? '')
    .split(' ')
    .map(Number);
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (linear: number) => {
    const x = Math.min(1, Math.max(0, linear));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  };
  return [
    encode(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    encode(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    encode(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

function luminance(color: Rgb): number {
  const [r = 0, g = 0, b = 0] = color.map((x) =>
    x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The tint the classes give the red at rest, 0 to 1. */
function tintOf(classes: string, theme: Theme): number {
  const find = (prefix: string) =>
    classes
      .split(' ')
      .find((name) => name.startsWith(`${prefix}bg-destructive/`))
      ?.split('/')[1];
  const tint = (theme === 'dark' && find('dark:')) || find('');
  return Number(tint) / 100;
}

describe('red text on its own tint (#2057)', () => {
  it.each(
    (['light', 'dark'] as const).flatMap((theme) =>
      ['background', 'card', 'popover'].flatMap(
        (surface) =>
          [
            [
              theme,
              surface,
              'button',
              buttonVariants({ variant: 'destructive' }),
            ],
            [
              theme,
              surface,
              'badge',
              badgeVariants({ variant: 'destructive' }),
            ],
          ] as const,
      ),
    ),
  )('%s theme, on %s: the %s reads at AA', (theme, surface, _, classes) => {
    const red = token(theme, 'destructive');
    const under = token(theme, surface);
    const tint = tintOf(classes, theme);
    const fill = red.map(
      (x, i) => x * tint + (under[i] ?? 0) * (1 - tint),
    ) as Rgb;
    const [light = 0, dark = 0] = [luminance(red), luminance(fill)].sort(
      (left, right) => right - left,
    );
    expect((light + 0.05) / (dark + 0.05)).toBeGreaterThanOrEqual(AA_TEXT);
  });
});
