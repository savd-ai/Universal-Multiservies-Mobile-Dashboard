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
  slides2048,
  swapSweets,
  sweetMove,
  type Dir,
  type GameSpec,
} from "@/lib/domain/human-check/games";
import { Board, Slot, Sweet, SWEET_NAMES, Tile2048, calm, dealDelay, numberTileStyle } from "./pieces";

// The four human-check minigames. They play with the same pure functions the server replays, report every
// accepted move (`onMove`) and say when the board is won or stuck. Keyboard: arrow keys / WASD (held keys don't
// repeat); touch: swipe (2048, Sweet swap) or tap. Pieces and look:
// pieces.tsx, candy.css. The rules run at once and the board then plays the move as an animation.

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

const stats = "relative flex w-full flex-wrap items-center justify-between gap-2 text-[13px]";
const frame = "mx-auto flex w-full max-w-[380px] flex-col items-center gap-3";

// ---------------------------------------------------------------- 2048

interface MovingTile {
  id: number;
  value: number;
  cell: number;
  born: "deal" | "spawn" | "merge";
  /** merged into another tile: glides there underneath it, removed with the next move */
  gone?: boolean;
}

export function Game2048({ spec, active, onMove, onWin, onStuck }: GameProps) {
  const [game, setGame] = useState(() => {
    const state = new2048(spec.seed, spec.size);
    const tiles = state.cells.flatMap<MovingTile>((value, cell) => (value ? [{ id: cell, value, cell, born: "deal" }] : []));
    return { state, tiles, nextId: spec.size * spec.size, turn: 0, gained: 0 };
  });
  const { state } = game;
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const play = (dir: Dir) => {
    if (!active) return;
    const { state: next, moved, gained } = move2048(state, dir);
    if (!moved) return;
    const bySource = new Map(slides2048(state, dir).map((x) => [x.from, x]));
    let nextId = game.nextId;
    const filled = new Set<number>();
    const merges: MovingTile[] = [];
    const tiles = game.tiles
      .filter((t) => !t.gone)
      .map((t) => {
        const slide = bySource.get(t.cell);
        if (!slide) return t;
        if (slide.merged && !filled.has(slide.to)) merges.push({ id: nextId++, value: t.value * 2, cell: slide.to, born: "merge" });
        filled.add(slide.to);
        return { ...t, cell: slide.to, gone: slide.merged };
      });
    const spawned = next.cells.flatMap<MovingTile>((value, cell) => (value && !filled.has(cell) ? [{ id: nextId++, value, cell, born: "spawn" }] : []));
    setGame({ state: next, tiles: [...tiles, ...merges, ...spawned], nextId, turn: game.turn + 1, gained });
    onMove(dir);
    if (maxTile(next) >= spec.target) onWin();
    else if (!canMove2048(next)) onStuck?.();
  };
  useDirectionKeys(active, play);
  const best = maxTile(state);
  return (
    <div className={frame}>
      <div className={stats}>
        <span className="hc-chip">Score {state.score.toLocaleString("en-US")}</span>
        {game.gained ? (
          <span key={game.turn} aria-hidden className="hc-float left-4">
            +{game.gained}
          </span>
        ) : null}
        <span className="hc-chip">
          Best {best} / {spec.target}
        </span>
      </div>
      <Board
        size={spec.size}
        role="group"
        aria-label={`2048 board, best tile ${best}, goal ${spec.target}`}
        onPointerDown={(e) => {
          swipe.current = { x: e.clientX, y: e.clientY };
        }}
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
          <Slot key={`hole-${i}`} cell={i} size={spec.size} className="hc-hole">
            <span className="sr-only">{v || "empty"}</span>
          </Slot>
        ))}
        {game.tiles.map((t) => (
          <Slot key={t.id} cell={t.cell} size={spec.size} z={t.gone ? 1 : 2}>
            <div aria-hidden className="size-full">
              <Tile2048
                value={t.value}
                className={cn(t.born === "merge" ? "hc-merge" : "hc-pop", t.value >= spec.target && "hc-goal")}
                style={{ animationDelay: t.born === "deal" ? dealDelay(t.cell, spec.size) : "90ms" }}
              />
            </div>
          </Slot>
        ))}
      </Board>
    </div>
  );
}

// ---------------------------------------------------------------- sweet swap

interface MovingSweet {
  id: number;
  kind: number;
  cell: number;
  /** rows a new sweet falls from above the board; undefined = dealt with the board */
  drop?: number;
  clearing?: boolean;
}

const SWAP_MS = 190;
const CLEAR_MS = 260;
const FALL_MS = 340;

const dealt = (cells: number[], firstId: number): MovingSweet[] => cells.map((kind, cell) => ({ id: firstId + cell, kind, cell }));

export function SweetSwap({ spec, active, onMove, onWin, onStuck }: GameProps) {
  const n = spec.size;
  const [state, setState] = useState(() => newSweets(spec.seed, n));
  const [sweets, setSweets] = useState(() => dealt(state.cells, 0));
  const [score, setScore] = useState(0);
  const [note, setNote] = useState<{ key: number; text: string } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [bad, setBad] = useState<number[]>([]);
  const nextId = useRef(n * n);
  const busy = useRef(false);
  const alive = useRef(true);
  const drag = useRef<{ cell: number; x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const left = spec.scramble - state.moves;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false; // restarted or another game: the running animation stops and reports nothing
    };
  }, []);

  const trySwap = async (a: number, b: number) => {
    setPicked(null);
    if (!active || busy.current || left <= 0) return;
    const move = sweetMove(n, a, b);
    if (move === null) return;
    const wait = (ms: number) => new Promise<boolean>((done) => window.setTimeout(() => done(alive.current), calm() ? 0 : ms));
    const swap = (list: MovingSweet[]) => list.map((s) => (s.cell === a ? { ...s, cell: b } : s.cell === b ? { ...s, cell: a } : s));
    const res = swapSweets(state, move);
    busy.current = true;
    let list = swap(sweets);
    setSweets(list);
    if (!res) {
      // nothing lines up: the two go there and back, shake, and the swap doesn't count
      if (!(await wait(SWAP_MS))) return;
      setSweets(swap(list));
      setBad([a, b]);
      if (!(await wait(SWAP_MS + 120))) return;
      setBad([]);
      busy.current = false;
      return;
    }
    onMove(move);
    setState(res.state);
    if (!(await wait(SWAP_MS))) return;
    let shown = state.score;
    for (const step of res.steps) {
      const cleared = new Set(step.cleared);
      shown += step.gained;
      setScore(shown);
      setNote({ key: nextId.current, text: step.cascade > 1 ? `Chain ×${step.cascade} · +${step.gained}` : `+${step.gained}` });
      list = list.map((s) => (cleared.has(s.cell) ? { ...s, clearing: true } : s));
      setSweets(list);
      if (!(await wait(CLEAR_MS))) return;
      const landing = new Map(step.from.flatMap((from, cell) => (from >= 0 ? [[from, cell] as const] : [])));
      const perColumn = Array<number>(n).fill(0);
      step.cleared.forEach((cell) => perColumn[cell % n]!++);
      const fresh = step.from.flatMap<MovingSweet>((from, cell) => (from < 0 ? [{ id: nextId.current++, kind: step.cells[cell]!, cell, drop: perColumn[cell % n] }] : []));
      list = [...list.filter((s) => !s.clearing).map((s) => ({ ...s, cell: landing.get(s.cell) ?? s.cell })), ...fresh];
      setSweets(list);
      if (!(await wait(FALL_MS))) return;
    }
    if (res.reshuffled) {
      setNote({ key: nextId.current, text: "No swaps left — new sweets!" });
      setSweets(dealt(res.state.cells, nextId.current));
      nextId.current += n * n;
      if (!(await wait(FALL_MS))) return;
    }
    busy.current = false;
    if (res.state.score >= spec.target) onWin();
    else if (res.state.moves >= spec.scramble) onStuck?.();
  };

  const tap = (cell: number) => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    if (!active || busy.current) return;
    if (picked === null || picked === cell) setPicked(picked === cell ? null : cell);
    else if (sweetMove(n, picked, cell) !== null) void trySwap(picked, cell);
    else setPicked(cell);
  };

  return (
    <div className={frame}>
      <div className={stats}>
        <span className="hc-chip">
          Score {score.toLocaleString("en-US")} / {spec.target.toLocaleString("en-US")}
        </span>
        <span className="hc-chip">Swaps left {left}</span>
      </div>
      <div className="relative w-full">
        <Board
          size={n}
          gap={5}
          role="group"
          aria-label={`Sweet swap board, score ${score} of ${spec.target}, ${left} swaps left`}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (!d) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
            // a drag that ends on the sweet it started from is followed by a click: not a tap
            dragged.current = (e.target as HTMLElement).closest("[data-cell]")?.getAttribute("data-cell") === String(d.cell);
            const col = d.cell % n;
            const target = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? (col < n - 1 ? d.cell + 1 : -1) : col > 0 ? d.cell - 1 : -1) : dy > 0 ? d.cell + n : d.cell - n;
            if (target >= 0 && target < n * n) void trySwap(d.cell, target);
          }}
        >
          {state.cells.map((kind, i) => (
            <Slot key={`cell-${i}`} cell={i} size={n}>
              <button
                type="button"
                data-cell={i}
                aria-label={`${SWEET_NAMES[kind]}, row ${Math.floor(i / n) + 1}, column ${(i % n) + 1}`}
                aria-pressed={picked === i}
                data-picked={picked === i}
                disabled={!active}
                onPointerDown={(e) => {
                  e.currentTarget.releasePointerCapture?.(e.pointerId); // touch: let the drag end over its neighbour
                  drag.current = { cell: i, x: e.clientX, y: e.clientY };
                  dragged.current = false;
                }}
                onClick={() => tap(i)}
                className="hc-cell size-full"
              />
            </Slot>
          ))}
          <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[14px]">
            {sweets.map((s) => (
              <Slot key={s.id} cell={s.cell} size={n} ms={s.drop === undefined ? 220 : FALL_MS}>
                <div className={cn("size-full", bad.includes(s.cell) && "hc-shake", picked === s.cell && "hc-wiggle")}>
                  <Sweet
                    kind={s.kind}
                    className={s.clearing ? "hc-clear" : s.drop !== undefined ? "hc-drop" : "hc-pop"}
                    style={s.clearing ? undefined : s.drop !== undefined ? ({ "--drop": s.drop } as React.CSSProperties) : { animationDelay: dealDelay(s.cell, n) }}
                  />
                </div>
              </Slot>
            ))}
          </div>
        </Board>
        {note ? (
          <div key={note.key} aria-hidden className="hc-note">
            {note.text}
          </div>
        ) : null}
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
  const solved = slideSolved(state);
  return (
    <div className={frame}>
      <div className={stats}>
        <span className="hc-chip">
          In place {placed} / {state.tiles.length - 1}
        </span>
      </div>
      <Board size={spec.size} role="group" aria-label="Slide puzzle">
        {state.tiles.map((_, i) => (
          <Slot key={`hole-${i}`} cell={i} size={spec.size} className="hc-hole" />
        ))}
        {/* one button per number, in number order: it keeps its place in the page and glides to its cell */}
        {state.tiles.slice(1).map((_, k) => {
          const t = k + 1;
          const cell = state.tiles.indexOf(t);
          const home = cell === k;
          return (
            <Slot key={t} cell={cell} size={spec.size} ms={170} z={1}>
              <div className={cn("size-full", solved ? "hc-hop" : "hc-pop")} style={{ animationDelay: solved ? `${k * 45}ms` : dealDelay(k, spec.size) }}>
                <button
                  type="button"
                  aria-label={`Tile ${t}, row ${Math.floor(cell / spec.size) + 1}, column ${(cell % spec.size) + 1}${home ? ", in place" : ""}`}
                  disabled={!active}
                  onClick={() => slide(cell)}
                  className={cn("hc-tile hc-face hc-press", home && "hc-home")}
                  style={numberTileStyle(t)}
                >
                  {t}
                </button>
              </div>
            </Slot>
          );
        })}
      </Board>
    </div>
  );
}

// ---------------------------------------------------------------- lights out

export function LightsOut({ spec, active, onMove, onWin }: GameProps) {
  const [game, setGame] = useState(() => {
    const state = newLights(spec.seed, spec.size, spec.scramble);
    return { state, flips: state.on.map(() => 0), pressed: -1, turn: 0 };
  });
  const { state } = game;
  const press = (cell: number) => {
    if (!active) return;
    const next = pressLight(state, cell);
    if (!next) return;
    setGame({ state: next, flips: game.flips.map((f, i) => (next.on[i] !== state.on[i] ? f + 1 : f)), pressed: cell, turn: game.turn + 1 });
    onMove(cell);
    if (lightsSolved(next)) onWin();
  };
  const lit = state.on.filter(Boolean).length;
  return (
    <div className={frame}>
      <div className={stats}>
        <span className="hc-chip">Lights on {lit}</span>
      </div>
      <Board size={spec.size} role="group" aria-label="Lights out board">
        {state.on.map((on, i) => (
          <Slot key={i} cell={i} size={spec.size}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`Light ${Math.floor(i / spec.size) + 1}-${(i % spec.size) + 1}, ${on ? "on" : "off"}`}
              disabled={!active}
              onClick={() => press(i)}
              className="hc-lamp hc-press size-full"
            >
              <span
                key={game.flips[i]}
                className={cn("hc-face", on ? "hc-light-on" : "hc-light-off", game.flips[i] ? "hc-flip" : "hc-pop")}
                style={{ animationDelay: !game.flips[i] ? dealDelay(i, spec.size) : i === game.pressed ? "0ms" : "70ms" }}
              />
              {i === game.pressed ? <span key={`ring-${game.turn}`} aria-hidden className="hc-ring" /> : null}
            </button>
          </Slot>
        ))}
      </Board>
    </div>
  );
}
