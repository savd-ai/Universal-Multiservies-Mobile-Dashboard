import { seedRng } from "../rng";

// The minigames behind the human check. Every game is deterministic from its seed: the browser plays it with these
// functions and sends the moves back, and the server replays the same moves with the same functions to see whether
// the target was really reached. Pure: no clock, no Math.random.

export type GameKind = "2048" | "slide" | "lights";
export type Difficulty = "easy" | "normal" | "hard";

export interface GameSpec {
  kind: GameKind;
  seed: string;
  /** board side */
  size: number;
  /** 2048: the tile to reach */
  target: number;
  /** slide: random blank moves used to shuffle · lights: cells pressed to scramble */
  scramble: number;
  /** a person can't finish faster than this */
  minSeconds: number;
}

type Shape = Omit<GameSpec, "kind" | "seed">;

/** What each game asks for at each difficulty (HUMAN_CHECK_DIFFICULTY). */
export const GAME_TABLE: Record<Difficulty, Record<GameKind, Shape>> = {
  easy: {
    "2048": { size: 4, target: 256, scramble: 0, minSeconds: 25 },
    slide: { size: 3, target: 0, scramble: 60, minSeconds: 10 },
    lights: { size: 4, target: 0, scramble: 6, minSeconds: 6 },
  },
  normal: {
    "2048": { size: 4, target: 512, scramble: 0, minSeconds: 60 },
    slide: { size: 4, target: 0, scramble: 120, minSeconds: 30 },
    lights: { size: 5, target: 0, scramble: 10, minSeconds: 12 },
  },
  hard: {
    "2048": { size: 4, target: 1024, scramble: 0, minSeconds: 150 },
    slide: { size: 4, target: 0, scramble: 300, minSeconds: 60 },
    lights: { size: 5, target: 0, scramble: 15, minSeconds: 20 },
  },
};

export const GAME_LABELS: Record<GameKind, { title: string; goal: (spec: GameSpec) => string; howTo: string }> = {
  "2048": {
    title: "2048",
    goal: (s) => `Merge tiles until one reaches ${s.target}.`,
    howTo: "Arrow keys or swipe: every tile slides, two equal tiles touching merge into one.",
  },
  slide: {
    title: "Slide puzzle",
    goal: (s) => `Put the tiles back in order, 1 to ${s.size * s.size - 1}.`,
    howTo: "Click a tile next to the gap (or use the arrow keys) to slide it.",
  },
  lights: {
    title: "Lights out",
    goal: () => "Switch every light off.",
    howTo: "Pressing a light flips it and the lights above, below, left and right of it.",
  },
};

export function specFor(kind: GameKind, seed: string, difficulty: Difficulty): GameSpec {
  return { kind, seed, ...GAME_TABLE[difficulty][kind] };
}

// ---------------------------------------------------------------- 2048

export type Dir = "U" | "D" | "L" | "R";
export const DIRS: readonly Dir[] = ["U", "D", "L", "R"];

export interface State2048 {
  seed: string;
  size: number;
  /** row-major, 0 = empty */
  cells: number[];
  score: number;
  /** spawns so far — spawn n always draws from seedRng(seed, "spawn", n) */
  spawns: number;
}

function spawn(s: State2048): State2048 {
  const empty = s.cells.flatMap((v, i) => (v === 0 ? [i] : []));
  if (!empty.length) return s;
  const r = seedRng(s.seed, "spawn", s.spawns);
  const at = empty[Math.floor(r() * empty.length) % empty.length]!;
  const cells = s.cells.slice();
  cells[at] = r() < 0.9 ? 2 : 4;
  return { ...s, cells, spawns: s.spawns + 1 };
}

export function new2048(seed: string, size = 4): State2048 {
  return spawn(spawn({ seed, size, cells: Array<number>(size * size).fill(0), score: 0, spawns: 0 }));
}

/** Cell indices of one line, in the order tiles travel towards (first = the wall they slide to). */
function line(size: number, dir: Dir, k: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < size; j++) {
    if (dir === "L") out.push(k * size + j);
    else if (dir === "R") out.push(k * size + (size - 1 - j));
    else if (dir === "U") out.push(j * size + k);
    else out.push((size - 1 - j) * size + k);
  }
  return out;
}

/** One move; `moved` is false (and the state unchanged) when nothing could slide. */
export function move2048(s: State2048, dir: Dir): { state: State2048; moved: boolean; gained: number } {
  const cells = s.cells.slice();
  let gained = 0;
  let moved = false;
  for (let k = 0; k < s.size; k++) {
    const idx = line(s.size, dir, k);
    const vals = idx.map((i) => cells[i]!).filter((v) => v !== 0);
    const merged: number[] = [];
    for (let i = 0; i < vals.length; i++) {
      if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
        merged.push(vals[i]! * 2);
        gained += vals[i]! * 2;
        i++;
      } else merged.push(vals[i]!);
    }
    idx.forEach((cell, j) => {
      const v = merged[j] ?? 0;
      if (cells[cell] !== v) moved = true;
      cells[cell] = v;
    });
  }
  if (!moved) return { state: s, moved: false, gained: 0 };
  return { state: spawn({ ...s, cells, score: s.score + gained }), moved: true, gained };
}

export function maxTile(s: State2048): number {
  return Math.max(0, ...s.cells);
}

export function canMove2048(s: State2048): boolean {
  return DIRS.some((d) => move2048(s, d).moved);
}

// ---------------------------------------------------------------- slide puzzle

export interface SlideState {
  size: number;
  /** row-major tile numbers, 0 = the gap; solved = 1..n-1 then 0 */
  tiles: number[];
}

const solvedTiles = (size: number) => [...Array.from({ length: size * size - 1 }, (_, i) => i + 1), 0];

function neighbours(size: number, i: number): number[] {
  const r = Math.floor(i / size);
  const c = i % size;
  const out: number[] = [];
  if (r > 0) out.push(i - size);
  if (r < size - 1) out.push(i + size);
  if (c > 0) out.push(i - 1);
  if (c < size - 1) out.push(i + 1);
  return out;
}

export function slideSolved(s: SlideState): boolean {
  return s.tiles.every((t, i) => t === (i === s.tiles.length - 1 ? 0 : i + 1));
}

/** A shuffle made of legal moves from the solved board, so it is always solvable. */
export function newSlide(seed: string, size: number, scramble: number): SlideState {
  const r = seedRng(seed, "slide");
  const tiles = solvedTiles(size);
  let gap = tiles.length - 1;
  let prev = -1;
  for (let step = 0; step < scramble || slideSolved({ size, tiles }); step++) {
    const options = neighbours(size, gap).filter((n) => n !== prev);
    const next = options[Math.floor(r() * options.length) % options.length]!;
    tiles[gap] = tiles[next]!;
    tiles[next] = 0;
    prev = gap;
    gap = next;
  }
  return { size, tiles };
}

/** Slide the tile in cell `cell` into the gap; null when it isn't next to the gap. */
export function slideAt(s: SlideState, cell: number): SlideState | null {
  const gap = s.tiles.indexOf(0);
  if (!Number.isInteger(cell) || cell < 0 || cell >= s.tiles.length || !neighbours(s.size, gap).includes(cell)) return null;
  const tiles = s.tiles.slice();
  tiles[gap] = tiles[cell]!;
  tiles[cell] = 0;
  return { size: s.size, tiles };
}

/** The cell an arrow key moves into the gap (the tile on the opposite side of the gap), or null. */
export function slideCellForKey(s: SlideState, dir: Dir): number | null {
  const gap = s.tiles.indexOf(0);
  const r = Math.floor(gap / s.size);
  const c = gap % s.size;
  if (dir === "U" && r < s.size - 1) return gap + s.size;
  if (dir === "D" && r > 0) return gap - s.size;
  if (dir === "L" && c < s.size - 1) return gap + 1;
  if (dir === "R" && c > 0) return gap - 1;
  return null;
}

// ---------------------------------------------------------------- lights out

export interface LightsState {
  size: number;
  on: boolean[];
}

export function pressLight(s: LightsState, cell: number): LightsState | null {
  if (!Number.isInteger(cell) || cell < 0 || cell >= s.on.length) return null;
  const on = s.on.slice();
  for (const i of [cell, ...neighbours(s.size, cell)]) on[i] = !on[i];
  return { size: s.size, on };
}

export function lightsSolved(s: LightsState): boolean {
  return s.on.every((v) => !v);
}

/** Press distinct random cells on a dark board, so the puzzle is always solvable. */
export function newLights(seed: string, size: number, scramble: number): LightsState {
  const r = seedRng(seed, "lights");
  const cells = Array.from({ length: size * size }, (_, i) => i);
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1)) % (i + 1);
    [cells[i], cells[j]] = [cells[j]!, cells[i]!];
  }
  let s: LightsState = { size, on: Array<boolean>(size * size).fill(false) };
  for (const c of cells.slice(0, Math.min(scramble, cells.length))) s = pressLight(s, c)!;
  if (lightsSolved(s)) s = pressLight(s, cells[0]!)!;
  return s;
}
