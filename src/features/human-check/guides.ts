import { pressLight, slideAt, type Dir, type GameKind, type GameSpec } from "@/lib/domain/human-check/games";

// What each game's walkthrough shows: steps with a sentence or two and a small board that plays by itself. A demo is
// a list of frames; pieces keep their id from frame to frame, so the player (walkthrough.tsx) glides them along.
// Slide and lights-out frames come from the game's own rules. tests/unit/human-check/guides.test.ts checks them all.

export interface DemoItem {
  id: string;
  cell: number;
  /** tile value, sweet kind, tile number, or 1/0 for a light */
  v: number;
  /** leaves the board: merged under another tile or cleared */
  gone?: boolean;
  /** rows a new sweet falls from above */
  drop?: number;
}

export interface DemoFrame {
  items: DemoItem[];
  /** the cell being pressed */
  hand?: number;
  /** the arrow key being pressed */
  dir?: Dir;
  shake?: number[];
  note?: string;
  ms?: number;
}

export interface GuideStep {
  title: string;
  text: string;
  size: number;
  frames: DemoFrame[];
}

// ---------------------------------------------------------------- 2048

const t = (id: string, v: number, cell: number, gone?: boolean): DemoItem => ({ id, v, cell, gone });

function guide2048(spec: GameSpec): GuideStep[] {
  const half = spec.target / 2;
  return [
    {
      title: "Slide everything at once",
      text: "Press an arrow key (or W A S D), or swipe. Every tile slides as far as it can, then one new tile appears.",
      size: 3,
      frames: [
        { items: [t("a", 2, 0), t("b", 4, 4)], ms: 900 },
        { items: [t("a", 2, 2), t("b", 4, 5), t("c", 2, 6)], dir: "R" },
        { items: [t("a", 2, 5), t("b", 4, 8), t("c", 2, 6), t("d", 2, 1)], dir: "D" },
        { items: [t("a", 2, 3), t("b", 4, 7), t("c", 2, 6), t("d", 2, 0), t("e", 2, 2)], dir: "L" },
      ],
    },
    {
      title: "Equal tiles merge",
      text: "When two tiles with the same number meet, they become one tile worth both: 2 + 2 = 4, 4 + 4 = 8, and so on.",
      size: 3,
      frames: [
        { items: [t("a", 2, 3), t("b", 2, 5), t("c", 4, 8)], ms: 900 },
        { items: [t("a", 2, 5, true), t("b", 2, 5, true), t("c", 4, 8), t("m", 4, 5)], dir: "R", note: "2 + 2 = 4" },
        { items: [t("c", 4, 8, true), t("m", 4, 8, true), t("n", 8, 8)], dir: "D", note: "4 + 4 = 8", ms: 1500 },
      ],
    },
    {
      title: "Keep the biggest tile in a corner",
      text: "Pick one corner and use mostly the two arrows that push towards it. The tiles line up by size and merge in a chain.",
      size: 3,
      frames: [
        { items: [t("a", 16, 3), t("b", 16, 6), t("c", 32, 7), t("d", 64, 8)], ms: 1000 },
        { items: [t("a", 16, 6, true), t("b", 16, 6, true), t("e", 32, 6), t("c", 32, 7), t("d", 64, 8)], dir: "D" },
        { items: [t("e", 32, 7, true), t("c", 32, 7, true), t("f", 64, 7), t("d", 64, 8)], dir: "R" },
        { items: [t("f", 64, 8, true), t("d", 64, 8, true), t("g", 128, 8)], dir: "R", ms: 1500 },
      ],
    },
    {
      title: `Reach ${spec.target} to win`,
      text: `Keep merging until one tile shows ${spec.target}. If the board fills up and nothing can merge, press Restart and try again.`,
      size: 3,
      frames: [
        { items: [t("a", half, 6), t("b", half, 8), t("c", 8, 5), t("d", 4, 1)], ms: 1000 },
        { items: [t("a", half, 8, true), t("b", half, 8, true), t("w", spec.target, 8), t("c", 8, 5), t("d", 4, 2)], dir: "R", note: "You win!", ms: 2000 },
      ],
    },
  ];
}

// ---------------------------------------------------------------- sweet swap

const board = (rows: string[]): DemoItem[] => rows.flatMap((row, r) => [...row].map((k, c) => ({ id: `s${r}${c}`, v: Number(k), cell: r * row.length + c })));
const swap = (items: DemoItem[], a: number, b: number) => items.map((s) => (s.cell === a ? { ...s, cell: b } : s.cell === b ? { ...s, cell: a } : s));
const clear = (items: DemoItem[], cells: number[]) => items.map((s) => (cells.includes(s.cell) ? { ...s, gone: true } : s));
/** Drop cleared sweets out, let the rest fall and fill each column from above with `fill` (left to right). */
function fall(items: DemoItem[], size: number, fill: number[], tag: string): DemoItem[] {
  const out: DemoItem[] = [];
  const queue = [...fill];
  for (const s of items) {
    if (s.gone) continue;
    const below = items.filter((x) => x.gone && x.cell % size === s.cell % size && x.cell > s.cell).length;
    out.push({ ...s, cell: s.cell + below * size });
  }
  for (let c = 0; c < size; c++) {
    const n = items.filter((x) => x.gone && x.cell % size === c).length;
    for (let r = 0; r < n; r++) out.push({ id: `${tag}${c}${r}`, v: queue.shift() ?? 0, cell: r * size + c, drop: n });
  }
  return out;
}

function guideSweets(spec: GameSpec): GuideStep[] {
  const start = board(["1235", "5441", "0040", "2351"]);
  const swapped = swap(start, 10, 11);
  const first = clear(swapped, [8, 9, 10]);
  const fallen = fall(first, 4, [3, 1, 0], "n");
  const second = clear(fallen, [9, 10, 11]);
  const settled = fall(second, 4, [2, 5, 3], "m");
  return [
    {
      title: "Swap two neighbours",
      text: "Drag a sweet onto the one beside, above or below it. You can also click one sweet and then its neighbour.",
      size: 4,
      frames: [
        { items: start, ms: 1000 },
        { items: start, hand: 10, ms: 800 },
        { items: swapped, hand: 11, ms: 1300 },
      ],
    },
    {
      title: "Line up three or more",
      text: "Three or more of a kind in a row or a column burst for 10 points each. The sweets above fall down and new ones drop in.",
      size: 4,
      frames: [
        { items: start, hand: 10, ms: 900 },
        { items: swapped, hand: 11, ms: 500 },
        { items: first, note: "+30", ms: 420 },
        { items: fallen, ms: 1400 },
      ],
    },
    {
      title: "Chains are worth more",
      text: "When falling sweets line up again, that round counts double, the next one triple. Swaps low on the board set off more chains.",
      size: 4,
      frames: [
        { items: swapped, ms: 900 },
        { items: first, note: "+30", ms: 420 },
        { items: fallen, ms: 700 },
        { items: second, note: "Chain ×2 · +60", ms: 420 },
        { items: settled, ms: 1500 },
      ],
    },
    {
      title: `Score ${spec.target.toLocaleString("en-US")} in ${spec.scramble} swaps`,
      text: "A swap that lines nothing up jumps back and doesn't cost you one, so take your time and look for the best move.",
      size: 4,
      frames: [
        { items: start, hand: 0, ms: 900 },
        { items: swap(start, 0, 1), hand: 1, ms: 350 },
        { items: start, shake: [0, 1], note: "Try another", ms: 1500 },
      ],
    },
  ];
}

// ---------------------------------------------------------------- slide puzzle

function slideDemo(tiles: number[], taps: number[]): DemoFrame[] {
  const size = 3;
  const items = (list: number[]) => Array.from({ length: 8 }, (_, k) => ({ id: `n${k + 1}`, v: k + 1, cell: list.indexOf(k + 1) }));
  const frames: DemoFrame[] = [{ items: items(tiles), ms: 900 }];
  let s = { size, tiles };
  for (const cell of taps) {
    frames.push({ items: items(s.tiles), hand: cell, ms: 620 });
    s = slideAt(s, cell)!;
    frames.push({ items: items(s.tiles), ms: 380 });
  }
  frames.push({ items: items(s.tiles), ms: 1400 });
  return frames;
}

function guideSlide(spec: GameSpec): GuideStep[] {
  const last = spec.size * spec.size - 1;
  return [
    {
      title: "Move a tile into the gap",
      text: "Click or tap a tile next to the gap and it slides in. The arrow keys work too: they push a tile in that direction.",
      size: 3,
      frames: slideDemo([1, 2, 3, 4, 5, 6, 7, 8, 0], [5, 4, 7]),
    },
    {
      title: "Finish the top row first",
      text: "Put the first row in order and then leave it alone. A tile in its right place gets a yellow ring.",
      size: 3,
      frames: slideDemo([1, 0, 2, 4, 5, 3, 7, 8, 6], [2, 5]),
    },
    {
      title: "Then work down, row by row",
      text: "Solve the next row the same way. For the last two rows, go column by column from the left.",
      size: 3,
      frames: slideDemo([1, 2, 3, 0, 5, 6, 4, 7, 8], [6, 7]),
    },
    {
      title: `1 to ${last}, gap at the end`,
      text: `You win when the tiles read 1 to ${last} from left to right and the gap is in the bottom right corner.`,
      size: 3,
      frames: slideDemo([1, 2, 3, 4, 0, 5, 7, 8, 6], [5, 8]),
    },
  ];
}

// ---------------------------------------------------------------- lights out

/** Frames for a 3×3 board scrambled by pressing `scramble`, then pressing `presses`. */
function lightsDemo(scramble: number[], presses: number[]): DemoFrame[] {
  let s = { size: 3, on: Array<boolean>(9).fill(false) };
  for (const c of scramble) s = pressLight(s, c)!;
  const items = () => s.on.map((on, i) => ({ id: `l${i}`, v: on ? 1 : 0, cell: i }));
  const frames: DemoFrame[] = [{ items: items(), ms: 900 }];
  for (const cell of presses) {
    frames.push({ items: items(), hand: cell, ms: 700 });
    s = pressLight(s, cell)!;
    frames.push({ items: items(), ms: 800 });
  }
  frames.push({ items: items(), ms: 900 });
  return frames;
}

function guideLights(): GuideStep[] {
  return [
    {
      title: "A press flips a cross",
      text: "Click or tap a light: it flips, and so do the lights above, below, left and right of it. On becomes off, off becomes on.",
      size: 3,
      frames: lightsDemo([], [4]),
    },
    {
      title: "Press twice to undo",
      text: "Pressing the same light again puts everything back. The order of your presses makes no difference.",
      size: 3,
      frames: lightsDemo([4], [8, 8]),
    },
    {
      title: "Chase the lights down",
      text: "Look at the top row and press the light right below each one that is on. The top row goes dark. Do the same for the next row.",
      size: 3,
      frames: lightsDemo([3, 4, 8], [3, 4, 8]),
    },
    {
      title: "Switch every light off",
      text: "If only the bottom row stays lit, press one or two lights in the top row and chase them down again. All dark: you win.",
      size: 3,
      frames: lightsDemo([0, 4, 8], [0, 4, 8]),
    },
  ];
}

export function guideFor(spec: GameSpec): GuideStep[] {
  const guides: Record<GameKind, (spec: GameSpec) => GuideStep[]> = { "2048": guide2048, sweets: guideSweets, slide: guideSlide, lights: guideLights };
  return guides[spec.kind](spec);
}
