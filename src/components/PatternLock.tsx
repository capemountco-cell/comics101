// 5x5 pattern lock. Drag across dots with a finger or mouse; release to submit.
// Keyboard: Tab to a dot and press Enter to add it, then use "Submit pattern".
import { useRef, useState, type PointerEvent } from "react";

import { GRID, extendPattern } from "@/lib/pattern";

const SIZE = 500;
const STEP = SIZE / GRID;
const HIT = 38;

const center = (d: number) => ({
  x: STEP / 2 + (d % GRID) * STEP,
  y: STEP / 2 + Math.floor(d / GRID) * STEP,
});

type Props = {
  onComplete: (pattern: number[]) => void;
  disabled?: boolean;
  /** Shows the last pattern in red briefly. */
  error?: boolean;
};

export function PatternLock({ onComplete, disabled = false, error = false }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [pattern, setPattern] = useState<number[]>([]);
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null);
  const drawing = useRef(false);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const patternRef = useRef<number[]>([]);

  const update = (p: number[]) => {
    patternRef.current = p;
    setPattern(p);
  };

  function toSvg(e: PointerEvent): { x: number; y: number } {
    const r = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * SIZE,
      y: ((e.clientY - r.top) / r.height) * SIZE,
    };
  }

  function hitDot(pt: { x: number; y: number }): number | null {
    for (let d = 0; d < GRID * GRID; d++) {
      const c = center(d);
      if (Math.hypot(c.x - pt.x, c.y - pt.y) < HIT) return d;
    }
    return null;
  }

  function onDown(e: PointerEvent<SVGSVGElement>) {
    if (disabled) return;
    // A new drawing cancels the pending clear of the previous one.
    if (clearTimer.current) clearTimeout(clearTimer.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const pt = toSvg(e);
    const d = hitDot(pt);
    update(d === null ? [] : [d]);
    setPointer(pt);
  }

  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (!drawing.current) return;
    const pt = toSvg(e);
    const d = hitDot(pt);
    if (d !== null) update(extendPattern(patternRef.current, d));
    setPointer(pt);
  }

  function finish() {
    if (!drawing.current) return;
    drawing.current = false;
    setPointer(null);
    const p = patternRef.current;
    if (p.length) onComplete(p);
    clearTimer.current = setTimeout(() => update([]), error ? 700 : 250);
  }

  const color = error ? "#E0245E" : "#7B2FF2";
  const points = pattern.map(center);
  const last = points.at(-1);

  return (
    // Sized to the screen's height too, so short phone screens fit everything without scrolling.
    <div className="relative mx-auto aspect-square w-full max-w-[min(300px,38dvh)]">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="size-full touch-none select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        role="img"
        aria-label="Pattern grid, 5 by 5 dots"
      >
        {points.length > 1 && (
          <polyline
            points={points.map((p) => `${p.x},${p.y}`).join(" ")}
            fill="none"
            stroke={color}
            strokeOpacity={0.9}
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {last && pointer && (
          <line
            x1={last.x}
            y1={last.y}
            x2={pointer.x}
            y2={pointer.y}
            stroke={color}
            strokeOpacity={0.5}
            strokeWidth={7}
            strokeLinecap="round"
          />
        )}
        {Array.from({ length: GRID * GRID }, (_, d) => {
          const c = center(d);
          const on = pattern.includes(d);
          return (
            <g key={d}>
              {on && <circle cx={c.x} cy={c.y} r={34} fill={color} fillOpacity={0.16} />}
              <circle
                cx={c.x}
                cy={c.y}
                r={on ? 17 : 12}
                fill={on ? color : "#C9C4DE"}
                className="transition-[r] duration-150"
              />
            </g>
          );
        })}
      </svg>

      {/* Keyboard access: invisible buttons over each dot. */}
      <div className="pointer-events-none absolute inset-0 grid grid-cols-5">
        {Array.from({ length: GRID * GRID }, (_, d) => (
          <button
            key={d}
            type="button"
            disabled={disabled}
            aria-label={`Dot row ${Math.floor(d / GRID) + 1}, column ${(d % GRID) + 1}${pattern.includes(d) ? ", selected" : ""}`}
            onClick={() => update(extendPattern(patternRef.current, d))}
            className="m-auto size-12 rounded-full opacity-0 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#7B2FF2]"
          />
        ))}
      </div>
      {pattern.length > 0 && !drawing.current && (
        <button
          type="button"
          onClick={() => {
            const p = patternRef.current;
            update([]);
            onComplete(p);
          }}
          className="sr-only focus:not-sr-only focus:absolute focus:-bottom-14 focus:left-1/2 focus:-translate-x-1/2 focus:rounded-full focus:bg-white focus:px-5 focus:py-3 focus:text-sm focus:font-semibold focus:text-black"
        >
          Submit pattern
        </button>
      )}
    </div>
  );
}
