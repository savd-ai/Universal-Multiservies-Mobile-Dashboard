"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import {
  canMove2048,
  lightsSolved,
  maxTile,
  move2048,
  new2048,
  newLights,
  newSlide,
  pressLight,
  slideAt,
  slideCellForKey,
  slideSolved,
  type Dir,
  type GameSpec,
} from "@/lib/domain/human-check/games";

// The three human-check minigames. They play with the same pure functions the server replays, report every
// accepted move (`onMove`) and say when the board is won or stuck. Keyboard: arrow keys / WASD (held keys don't
// repeat); touch: swipe (2048) or tap.

export interface GameProps {
  spec: GameSpec;
  /** false while the result is being checked or after the game ended */
  active: boolean;
  onMove: (move: string | number) => void;
  onWin: () => void;
  onStuck?: () => void;
}

const KEY_DIRS: Record<string, Dir> = { ArrowUp: "U", ArrowDown: "D", ArrowLeft: "L", ArrowRight: "R", w: "U", s: "D", a: "L", d: "R", W: "U", S: "D", A: "L", D: "R" };

/** Arrow keys and WASD → a direction; ignores key repeat and typing in fields. */
function useDirectionKeys(active: boolean, onDir: (d: Dir) => void): void {
  const handler = useRef(onDir);
  useEffect(() => {
    handler.current = onDir;
  });
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      const dir = KEY_DIRS[e.key];
      if (!dir || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      e.preventDefault();
      if (!e.repeat) handler.current(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);
}

const board = "grid aspect-square w-full max-w-[360px] touch-none gap-2 rounded-card border border-line bg-input p-2 select-none";

// ---------------------------------------------------------------- 2048

function tileStyle(v: number): React.CSSProperties {
  if (!v) return {};
  const step = Math.log2(v); // 1 (2) … 11 (2048)
  const mix = Math.min(100, 10 + step * 9);
  return {
    background: v >= 512 ? `color-mix(in oklab, var(--warn) ${Math.min(100, 45 + (step - 9) * 20)}%, var(--accent))` : `color-mix(in oklab, var(--accent) ${mix}%, var(--surface))`,
    color: mix >= 55 || v >= 512 ? "var(--on-accent)" : "var(--text)",
  };
}

export function Game2048({ spec, active, onMove, onWin, onStuck }: GameProps) {
  const [state, setState] = useState(() => new2048(spec.seed, spec.size));
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const play = (dir: Dir) => {
    if (!active) return;
    const { state: next, moved } = move2048(state, dir);
    if (!moved) return;
    setState(next);
    onMove(dir);
    if (maxTile(next) >= spec.target) onWin();
    else if (!canMove2048(next)) onStuck?.();
  };
  useDirectionKeys(active, play);
  const best = maxTile(state);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full max-w-[360px] justify-between font-mono text-meta tracking-meta text-muted uppercase">
        <span>
          Score <b className="text-fg">{state.score.toLocaleString("en-US")}</b>
        </span>
        <span>
          Best tile <b className={cn(best >= spec.target ? "text-accent" : "text-fg")}>{best}</b> / {spec.target}
        </span>
      </div>
      <div
        role="grid"
        aria-label={`2048 board, best tile ${best}, goal ${spec.target}`}
        className={board}
        style={{ gridTemplateColumns: `repeat(${spec.size}, minmax(0, 1fr))` }}
        onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
        onPointerUp={(e) => {
          const s = swipe.current;
          swipe.current = null;
          if (!s) return;
          const dx = e.clientX - s.x;
          const dy = e.clientY - s.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          play(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U");
        }}
      >
        {state.cells.map((v, i) => (
          <div
            key={i}
            role="gridcell"
            aria-label={v ? String(v) : "empty"}
            className={cn("flex items-center justify-center rounded-mini font-display font-semibold tabular-nums transition-colors duration-100", v ? "shadow-card" : "bg-surface/50")}
            style={{ ...tileStyle(v), fontSize: v >= 1024 ? "clamp(15px, 5vw, 24px)" : v >= 128 ? "clamp(17px, 6vw, 28px)" : "clamp(20px, 7vw, 32px)" }}
          >
            {v || ""}
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- slide puzzle

export function SlidePuzzle({ spec, active, onMove, onWin }: GameProps) {
  const [state, setState] = useState(() => newSlide(spec.seed, spec.size, spec.scramble));
  const slide = (cell: number | null) => {
    if (!active || cell === null) return;
    const next = slideAt(state, cell);
    if (!next) return;
    setState(next);
    onMove(cell);
    if (slideSolved(next)) onWin();
  };
  useDirectionKeys(active, (dir) => slide(slideCellForKey(state, dir)));
  const placed = state.tiles.filter((t, i) => t !== 0 && t === i + 1).length;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full max-w-[360px] justify-between font-mono text-meta tracking-meta text-muted uppercase">
        <span>
          In place <b className="text-fg">{placed}</b> / {state.tiles.length - 1}
        </span>
      </div>
      <div role="grid" aria-label="Slide puzzle" className={board} style={{ gridTemplateColumns: `repeat(${spec.size}, minmax(0, 1fr))` }}>
        {state.tiles.map((t, i) =>
          t === 0 ? (
            <div key={i} role="gridcell" aria-label="gap" />
          ) : (
            <button
              key={i}
              type="button"
              role="gridcell"
              aria-label={`Tile ${t}`}
              disabled={!active}
              onClick={() => slide(i)}
              className={cn(
                "flex items-center justify-center rounded-mini border font-display font-semibold tabular-nums shadow-card transition-colors",
                t === i + 1 ? "border-teal/40 bg-teal-t text-accent" : "border-line bg-surface text-fg hover:border-tone/30",
              )}
              style={{ fontSize: spec.size > 3 ? "clamp(18px, 6vw, 28px)" : "clamp(22px, 8vw, 36px)" }}
            >
              {t}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- lights out

export function LightsOut({ spec, active, onMove, onWin }: GameProps) {
  const [state, setState] = useState(() => newLights(spec.seed, spec.size, spec.scramble));
  const press = (cell: number) => {
    if (!active) return;
    const next = pressLight(state, cell);
    if (!next) return;
    setState(next);
    onMove(cell);
    if (lightsSolved(next)) onWin();
  };
  const lit = state.on.filter(Boolean).length;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="flex w-full max-w-[360px] justify-between font-mono text-meta tracking-meta text-muted uppercase">
        <span>
          Lights on <b className="text-fg">{lit}</b>
        </span>
      </div>
      <div role="group" aria-label="Lights out board" className={board} style={{ gridTemplateColumns: `repeat(${spec.size}, minmax(0, 1fr))` }}>
        {state.on.map((on, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={on}
            aria-label={`Light ${Math.floor(i / spec.size) + 1}-${(i % spec.size) + 1}, ${on ? "on" : "off"}`}
            disabled={!active}
            onClick={() => press(i)}
            className={cn("rounded-mini border transition-[background-color,box-shadow] duration-150", on ? "border-transparent bg-accent shadow-[0_0_18px_var(--glow)]" : "border-line bg-surface hover:border-tone/30")}
          />
        ))}
      </div>
    </div>
  );
}
