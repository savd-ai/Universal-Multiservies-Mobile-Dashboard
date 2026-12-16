import { seedRng } from "@/lib/domain/rng";
import {
  DIRS,
  canMove2048,
  maxTile,
  move2048,
  new2048,
  newLights,
  newSlide,
  newSweets,
  slideAt,
  slideSolved,
  swapSweets,
  type Dir,
  type GameSpec,
  type SlideState,
} from "@/lib/domain/human-check/games";

// Test players for the human-check games: a greedy 2048 player, a breadth-first slide solver and a GF(2) lights-out
// solver, plus human-looking move timings.

/** Greedy 2048: first direction (D, L, R, U) that changes the board, until the target or no moves. */
export function play2048(spec: GameSpec): { moves: Dir[]; best: number } {
  let s = new2048(spec.seed, spec.size);
  const moves: Dir[] = [];
  const order: Dir[] = ["D", "L", "R", "U"];
  while (maxTile(s) < spec.target && canMove2048(s) && moves.length < 5000) {
    const dir = order.find((d) => move2048(s, d).moved)!;
    s = move2048(s, dir).state;
    moves.push(dir);
  }
  return { moves, best: maxTile(s) };
}

/** Breadth-first search over slide positions (small scrambles only). Returns cells to slide into the gap. */
export function solveSlide(spec: GameSpec): number[] {
  const start = newSlide(spec.seed, spec.size, spec.scramble);
  const key = (s: SlideState) => s.tiles.join(",");
  const seen = new Map<string, { prev: string | null; move: number | null; state: SlideState }>([[key(start), { prev: null, move: null, state: start }]]);
  const queue = [start];
  while (queue.length) {
    const s = queue.shift()!;
    if (slideSolved(s)) {
      const path: number[] = [];
      for (let k: string | null = key(s); k; ) {
        const node: { prev: string | null; move: number | null } = seen.get(k)!;
        if (node.move !== null) path.unshift(node.move);
        k = node.prev;
      }
      return path;
    }
    for (let cell = 0; cell < s.tiles.length; cell++) {
      const next = slideAt(s, cell);
      if (!next || seen.has(key(next))) continue;
      seen.set(key(next), { prev: key(s), move: cell, state: next });
      queue.push(next);
    }
  }
  throw new Error("unsolvable");
}

/** Lights out as a linear system over GF(2): which cells to press so every light ends off. */
export function solveLights(spec: GameSpec): number[] {
  const start = newLights(spec.seed, spec.size, spec.scramble);
  const n = start.on.length;
  const size = spec.size;
  const rows = Array.from({ length: n }, (_, i) => {
    const row = Array<number>(n + 1).fill(0);
    const r = Math.floor(i / size);
    const c = i % size;
    for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const rr = r + dr;
      const cc = c + dc;
      if (rr >= 0 && rr < size && cc >= 0 && cc < size) row[rr * size + cc] = 1;
    }
    row[n] = start.on[i] ? 1 : 0;
    return row;
  });
  const pivotCol: number[] = [];
  let rank = 0;
  for (let col = 0; col < n && rank < n; col++) {
    const p = rows.findIndex((row, i) => i >= rank && row[col] === 1);
    if (p < 0) continue;
    [rows[rank], rows[p]] = [rows[p]!, rows[rank]!];
    for (let i = 0; i < n; i++) if (i !== rank && rows[i]![col] === 1) rows[i] = rows[i]!.map((v, j) => v ^ rows[rank]![j]!);
    pivotCol[rank++] = col;
  }
  const press = Array<number>(n).fill(0);
  for (let i = 0; i < rank; i++) press[pivotCol[i]!] = rows[i]![n]!;
  return press.flatMap((v, i) => (v ? [i] : []));
}

/** Irregular gaps of 180–700 ms, like a person; `gap` overrides with a fixed step (a script). */
export function humanTimes(count: number, seed = "times", gap?: number): number[] {
  const r = seedRng(seed);
  const out: number[] = [];
  let t = 900;
  for (let i = 0; i < count; i++) {
    t += gap ?? 180 + Math.round(r() * 520);
    out.push(t);
  }
  return out;
}

export const ALL_DIRS = DIRS;

/** Sweet swap as a person plays it: the swap that bursts most sweets at once (then the lowest one), blind to the drops. */
export function playSweets(spec: GameSpec): { moves: number[]; score: number } {
  let s = newSweets(spec.seed, spec.size);
  const moves: number[] = [];
  while (s.score < spec.target && s.moves < spec.scramble) {
    let best: { m: number; value: number } | null = null;
    for (let m = 0; m < spec.size * spec.size * 2; m++) {
      const next = swapSweets(s, m);
      if (!next) continue;
      const burst = next.steps[0]!.cleared;
      const value = burst.length * 100 + Math.max(...burst);
      if (!best || value > best.value) best = { m, value };
    }
    if (!best) break;
    s = swapSweets(s, best.m)!.state;
    moves.push(best.m);
  }
  return { moves, score: s.score };
}
