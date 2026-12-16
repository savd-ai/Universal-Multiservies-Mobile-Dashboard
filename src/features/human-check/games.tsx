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
  newSweets,
  pressLight,
  slideAt,
  slideCellForKey,
  slideSolved,
  swapSweets,
  sweetMove,
  type Dir,
  type GameSpec,
} from "@/lib/domain/human-check/games";

// The four human-check minigames. They play with the same pure functions the server replays, report every
// accepted move (`onMove`) and say when the board is won or stuck. Keyboard: arrow keys / WASD (held keys don't
// repeat); touch: swipe (2048, Sweet swap) or tap. Candy look: candy.css.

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

const board = "hc-board grid aspect-square w-full max-w-[380px] touch-none gap-2 select-none";
const stats = "flex w-full max-w-[380px] flex-wrap items-center justify-between gap-2 text-[13px]";

// ---------------------------------------------------------------- 2048

/** candy gradient per tile value (2 … 2048); dark text on the light candies */
const TILE_CANDY: Record<number, [string, boolean]> = {
  2: ["linear-gradient(160deg, #ffa9d2, #ff4f9a)", false],
  4: ["linear-gradient(160deg, #ffc58a, #ff7a2f)", false],
  8: ["linear-gradient(160deg, #fff3a0, #ffc21a)", true],
  16: ["linear-gradient(160deg, #c3ff9b, #3fd45a)", true],
  32: ["linear-gradient(160deg, #8ff5e2, #13b8a6)", false],
  64: ["linear-gradient(160deg, #9ed6ff, #2b7bff)", false],
  128: ["linear-gradient(160deg, #dcb5ff, #8b3dff)", false],
  256: ["linear-gradient(160deg, #ffa3e6, #d62fbf)", false],
  512: ["linear-gradient(140deg, #ffe066, #ff6b6b 50%, #c13cff)", false],
  1024: ["linear-gradient(140deg, #6bffd8, #3d7bff 50%, #b53dff)", false],
  2048: ["linear-gradient(140deg, #fff6b0, #ffc400 45%, #ff7a00)", true],
};

function tileCandy(v: number): [string, boolean] {
  return TILE_CANDY[v] ?? ["linear-gradient(140deg, #ff6bd6, #6b5bff)", false];
}

export function Game2048({ spec, active, onMove, onWin, onStuck }: GameProps) {
  const [game, setGame] = useState(() => ({ state: new2048(spec.seed, spec.size), fresh: [] as number[] }));
  const { state } = game;
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const play = (dir: Dir) => {
    if (!active) return;
    const { state: next, moved } = move2048(state, dir);
    if (!moved) return;
    setGame({ state: next, fresh: next.cells.flatMap((v, i) => (v && v !== state.cells[i] ? [i] : [])) });
    onMove(dir);
    if (maxTile(next) >= spec.target) onWin();
    else if (!canMove2048(next)) onStuck?.();
  };
  useDirectionKeys(active, play);
  const best = maxTile(state);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className={stats}>
        <span className="hc-chip">Score {state.score.toLocaleString("en-US")}</span>
        <span className="hc-chip">
          Best {best} / {spec.target}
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
        {state.cells.map((v, i) => {
          if (!v) return <div key={i} role="gridcell" aria-label="empty" className="hc-hole" />;
          const [background, dark] = tileCandy(v);
          const fresh = game.fresh.includes(i);
          return (
            <div
              key={fresh ? `${i}:${state.spawns}` : i}
              role="gridcell"
              aria-label={String(v)}
              className={cn("hc-tile flex items-center justify-center font-display font-bold tabular-nums", dark && "hc-tile-dark", fresh && "hc-pop")}
              style={{ background, fontSize: v >= 1024 ? "clamp(15px, 5vw, 24px)" : v >= 128 ? "clamp(17px, 6vw, 28px)" : "clamp(20px, 7vw, 32px)" }}
            >
              {v}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- sweet swap

const SWEET_NAMES = ["Strawberry drop", "Orange chew", "Lemon diamond", "Lime gem", "Blueberry drop", "Grape star"];

export function SweetSwap({ spec, active, onMove, onWin, onStuck }: GameProps) {
  const [game, setGame] = useState(() => ({ state: newSweets(spec.seed, spec.size), fresh: [] as number[], bad: [] as number[], tick: 0 }));
  const [picked, setPicked] = useState<number | null>(null);
  const drag = useRef<{ cell: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const { state } = game;
  const left = spec.scramble - state.moves;

  const trySwap = (a: number, b: number) => {
    setPicked(null);
    if (!active || left <= 0) return;
    const move = sweetMove(spec.size, a, b);
    if (move === null) return;
    const res = swapSweets(state, move);
    if (!res) {
      setGame((g) => ({ ...g, fresh: [], bad: [a, b], tick: g.tick + 1 })); // no line: the pair shakes and stays
      return;
    }
    const changed = res.state.cells.flatMap((v, i) => (v !== state.cells[i] || res.cleared.includes(i) ? [i] : []));
    setGame((g) => ({ state: res.state, fresh: changed, bad: [], tick: g.tick + 1 }));
    onMove(move);
    if (res.state.score >= spec.target) onWin();
    else if (res.state.moves >= spec.scramble) onStuck?.();
  };

  const tap = (cell: number) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (!active) return;
    if (picked === null || picked === cell) setPicked(picked === cell ? null : cell);
    else if (sweetMove(spec.size, picked, cell) !== null) trySwap(picked, cell);
    else setPicked(cell);
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className={stats}>
        <span className="hc-chip">
          Score {state.score.toLocaleString("en-US")} / {spec.target.toLocaleString("en-US")}
        </span>
        <span className="hc-chip">Swaps left {left}</span>
      </div>
      <div
        role="grid"
        aria-label={`Sweet swap board, score ${state.score} of ${spec.target}, ${left} swaps left`}
        className={board}
        style={{ gridTemplateColumns: `repeat(${spec.size}, minmax(0, 1fr))`, gap: 5, padding: 7 }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
          dragged.current = true;
          const n = spec.size;
          const target = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? (d.cell % n < n - 1 ? d.cell + 1 : -1) : d.cell % n > 0 ? d.cell - 1 : -1) : dy > 0 ? d.cell + n : d.cell - n;
          if (target >= 0 && target < n * n) trySwap(d.cell, target);
          else dragged.current = false;
        }}
      >
        {state.cells.map((kind, i) => {
          const fresh = game.fresh.includes(i);
          const bad = game.bad.includes(i);
          return (
            <button
              key={fresh || bad ? `${i}:${game.tick}` : i}
              type="button"
              role="gridcell"
              aria-label={`${SWEET_NAMES[kind]}, row ${Math.floor(i / spec.size) + 1}, column ${(i % spec.size) + 1}`}
              aria-selected={picked === i}
              data-picked={picked === i}
              disabled={!active || left <= 0}
              onPointerDown={(e) => (drag.current = { cell: i, x: e.clientX, y: e.clientY })}
              onClick={() => tap(i)}
              className={cn("hc-cell aspect-square", fresh && "hc-pop", bad && "hc-shake")}
            >
              <span aria-hidden className={`hc-sweet hc-sweet-${kind}`} />
            </button>
          );
        })}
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
      <div className={stats}>
        <span className="hc-chip">
          In place {placed} / {state.tiles.length - 1}
        </span>
      </div>
      <div role="grid" aria-label="Slide puzzle" className={board} style={{ gridTemplateColumns: `repeat(${spec.size}, minmax(0, 1fr))` }}>
        {state.tiles.map((t, i) => {
          if (t === 0) return <div key={i} role="gridcell" aria-label="gap" className="hc-hole" />;
          const hue = (t * 47 + 320) % 360;
          const home = t === i + 1;
          return (
            <button
              key={i}
              type="button"
              role="gridcell"
              aria-label={`Tile ${t}${home ? ", in place" : ""}`}
              disabled={!active}
              onClick={() => slide(i)}
              className="hc-tile flex items-center justify-center font-display font-bold tabular-nums transition-transform hover:scale-[1.04]"
              style={{
                background: `linear-gradient(160deg, hsl(${hue} 95% 76%), hsl(${hue} 85% 52%))`,
                boxShadow: home ? "0 0 0 3px #fff27a, 0 0 16px rgba(255, 242, 122, 0.8)" : undefined,
                fontSize: spec.size > 3 ? "clamp(18px, 6vw, 28px)" : "clamp(22px, 8vw, 36px)",
              }}
            >
              {t}
            </button>
          );
        })}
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
      <div className={stats}>
        <span className="hc-chip">Lights on {lit}</span>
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
            className={cn("rounded-[14px] transition-[background,box-shadow] duration-150", on ? "hc-light-on" : "hc-light-off")}
          />
        ))}
      </div>
    </div>
  );
}
