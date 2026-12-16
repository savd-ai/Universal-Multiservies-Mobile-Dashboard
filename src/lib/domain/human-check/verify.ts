import {
  DIRS,
  lightsSolved,
  maxTile,
  move2048,
  new2048,
  newLights,
  newSlide,
  newSweets,
  pressLight,
  slideAt,
  slideSolved,
  swapSweets,
  type Dir,
  type GameSpec,
} from "./games";

// Server-side judgement of a finished game: replay the moves from the seed (the browser's word on the result counts
// for nothing) and check that the timing looks like a person — not faster than people play, not machine-regular,
// and not more time than really passed since the challenge was issued. Pure: the caller passes the elapsed time.

export interface Attempt {
  /** 2048: "U" | "D" | "L" | "R" · sweets: cell × 2 + (0 right | 1 down) · slide: cell slid into the gap · lights: cell pressed */
  moves: (string | number)[];
  /** ms since the board was shown, one per move */
  times: number[];
}

export type Verdict =
  | { ok: true; moves: number; seconds: number; result: number }
  | { ok: false; reason: "bad_input" | "not_finished" | "too_fast" | "robotic" | "time_mismatch"; message: string };

export const MAX_MOVES = 6000;
/** quicker than this between two moves is a script (key repeat is ignored by the client) */
export const MIN_GAP_MS = 40;
/** gaps between moves that vary less than this (coefficient of variation) are machine-regular */
export const MIN_GAP_VARIATION = 0.2;
/** clock difference allowed between the browser's game timer and the server */
export const CLOCK_SLACK_MS = 3000;

const fail = (reason: Exclude<Verdict, { ok: true }>["reason"], message: string): Verdict => ({ ok: false, reason, message });

function replay(spec: GameSpec, moves: (string | number)[]): { done: boolean; result: number } | null {
  if (spec.kind === "2048") {
    let s = new2048(spec.seed, spec.size);
    for (const m of moves) {
      if (typeof m !== "string" || !DIRS.includes(m as Dir)) return null;
      s = move2048(s, m as Dir).state;
      if (maxTile(s) >= spec.target) return { done: true, result: maxTile(s) };
    }
    return { done: false, result: maxTile(s) };
  }
  if (spec.kind === "sweets") {
    let s = newSweets(spec.seed, spec.size);
    for (const m of moves) {
      if (s.moves >= spec.scramble) return null; // more swaps than the game allows
      const next = typeof m === "number" ? swapSweets(s, m) : null;
      if (!next) return null;
      s = next.state;
      if (s.score >= spec.target) return { done: true, result: s.score };
    }
    return { done: false, result: s.score };
  }
  if (spec.kind === "slide") {
    let s = newSlide(spec.seed, spec.size, spec.scramble);
    for (const m of moves) {
      const next = typeof m === "number" ? slideAt(s, m) : null;
      if (!next) return null;
      s = next;
    }
    return { done: slideSolved(s), result: moves.length };
  }
  let s = newLights(spec.seed, spec.size, spec.scramble);
  for (const m of moves) {
    const next = typeof m === "number" ? pressLight(s, m) : null;
    if (!next) return null;
    s = next;
  }
  return { done: lightsSolved(s), result: moves.length };
}

export function verifyAttempt(spec: GameSpec, attempt: Attempt, elapsedMs: number): Verdict {
  const { moves, times } = attempt;
  if (!moves.length || moves.length !== times.length || moves.length > MAX_MOVES) return fail("bad_input", "The game record is incomplete.");
  for (let i = 0; i < times.length; i++) {
    const t = times[i]!;
    if (!Number.isFinite(t) || t < 0 || (i > 0 && t < times[i - 1]!)) return fail("bad_input", "The game record is out of order.");
  }
  const outcome = replay(spec, moves);
  if (!outcome) return fail("bad_input", "The game record contains a move that isn't possible.");
  if (!outcome.done) return fail("not_finished", spec.kind === "2048" ? `The best tile was ${outcome.result}; the goal is ${spec.target}.` : spec.kind === "sweets" ? `The score was ${outcome.result}; the goal is ${spec.target}.` : "The puzzle isn't solved yet.");
  const last = times[times.length - 1]!;
  if (last > elapsedMs + CLOCK_SLACK_MS) return fail("time_mismatch", "The game took longer than the time that has passed.");
  if (last < spec.minSeconds * 1000) return fail("too_fast", "That was faster than a person can play.");
  const gaps = times.slice(1).map((t, i) => t - times[i]!);
  if (gaps.some((g) => g < MIN_GAP_MS)) return fail("too_fast", "Moves came faster than a person can make them.");
  if (gaps.length >= 15) {
    const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    const sd = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    if (mean > 0 && sd / mean < MIN_GAP_VARIATION) return fail("robotic", "The moves were too evenly timed.");
  }
  return { ok: true, moves: moves.length, seconds: Math.round(last / 1000), result: outcome.result };
}
