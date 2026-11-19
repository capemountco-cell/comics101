// Pattern-lock geometry for a 5x5 grid. Dots are numbered 0-24, left to right, top to bottom.

export const GRID = 5;
export const MIN_DOTS = 4;

export const dotRow = (d: number) => Math.floor(d / GRID);
export const dotCol = (d: number) => d % GRID;

function gcd(a: number, b: number): number {
  return b === 0 ? Math.abs(a) : gcd(b, a % b);
}

/**
 * Adds `next` to the pattern, first adding any unused dots that sit exactly on the
 * straight line from the last dot (like jumping over a dot on a phone lock screen).
 * Returns the pattern unchanged if `next` is already used.
 */
export function extendPattern(pattern: number[], next: number): number[] {
  if (pattern.includes(next)) return pattern;
  const last = pattern.at(-1);
  if (last === undefined) return [next];
  const dr = dotRow(next) - dotRow(last);
  const dc = dotCol(next) - dotCol(last);
  const steps = gcd(dr, dc);
  const out = [...pattern];
  for (let i = 1; i < steps; i++) {
    const between = (dotRow(last) + (dr / steps) * i) * GRID + dotCol(last) + (dc / steps) * i;
    if (!out.includes(between)) out.push(between);
  }
  out.push(next);
  return out;
}

export const samePattern = (a: number[], b: number[]) =>
  a.length === b.length && a.every((d, i) => d === b[i]);
