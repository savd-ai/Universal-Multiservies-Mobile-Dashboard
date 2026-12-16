import { describe, expect, it } from "vitest";
import {
  GAME_TABLE,
  lightsSolved,
  maxTile,
  move2048,
  new2048,
  newLights,
  newSlide,
  pressLight,
  slideAt,
  slideSolved,
  specFor,
  type GameSpec,
} from "@/lib/domain/human-check/games";
import { MIN_GAP_MS, verifyAttempt } from "@/lib/domain/human-check/verify";
import { humanTimes, play2048, playSweets, solveLights, solveSlide } from "./solvers";
import { newSweets, slides2048, swapSweets, sweetMatches, sweetMove, sweetSwapCells } from "@/lib/domain/human-check/games";

// The human-check games are deterministic from their seed (the browser and the server must agree move for move),
// and verifyAttempt only accepts a replayed win with human timing.

describe("2048", () => {
  it("deals the same board from the same seed and a different one from another", () => {
    expect(new2048("seed-a").cells).toEqual(new2048("seed-a").cells);
    expect(new2048("seed-a").cells.filter(Boolean)).toHaveLength(2);
    const boards = new Set(["a", "b", "c", "d", "e"].map((s) => new2048(s).cells.join()));
    expect(boards.size).toBeGreaterThan(1);
  });

  it("slides, merges once per pair, scores the merges and spawns one tile", () => {
    const s = { seed: "x", size: 4, cells: [2, 2, 2, 2, 4, 0, 4, 0, 0, 0, 0, 0, 8, 8, 16, 0], score: 0, spawns: 0 };
    const { state, moved, gained } = move2048(s, "L");
    expect(moved).toBe(true);
    expect(state.cells.slice(0, 4)).toEqual([4, 4, 0, 0]);
    expect(state.cells.slice(12, 16).slice(0, 2)).toEqual([16, 16]);
    expect(gained).toBe(4 + 4 + 8 + 16);
    expect(state.score).toBe(32);
    expect(state.cells.filter(Boolean).length).toBe(s.cells.filter(Boolean).length - 4 + 1);
  });

  it("tells the animation where every tile goes, in step with the move itself", () => {
    for (const seed of ["anim-1", "anim-2", "anim-3"]) {
      let s = new2048(seed);
      for (let turn = 0; turn < 120; turn++) {
        const dir = (["L", "D", "R", "U"] as const)[turn % 4]!;
        const slides = slides2048(s, dir);
        expect(slides.map((x) => x.from).sort((a, b) => a - b)).toEqual(s.cells.flatMap((v, i) => (v ? [i] : [])));
        const sum = Array<number>(16).fill(0);
        for (const x of slides) sum[x.to] += s.cells[x.from]!;
        const next = move2048(s, dir);
        expect(slides.some((x) => x.from !== x.to)).toBe(next.moved);
        const differing = sum.flatMap((v, i) => (v !== next.state.cells[i] ? [i] : []));
        expect(differing).toHaveLength(next.moved ? 1 : 0); // only the spawned tile
        s = next.state;
      }
    }
  });

  it("does nothing (and spawns nothing) when no tile can move", () => {
    const s = { seed: "x", size: 2, cells: [2, 4, 4, 2], score: 0, spawns: 0 };
    for (const d of ["U", "D", "L", "R"] as const) expect(move2048(s, d)).toEqual({ state: s, moved: false, gained: 0 });
  });
});

describe("slide puzzle and lights out", () => {
  it("shuffles into a solvable, unsolved position", () => {
    const spec = { ...specFor("slide", "slide-seed", "easy"), scramble: 12 };
    const start = newSlide(spec.seed, spec.size, spec.scramble);
    expect(slideSolved(start)).toBe(false);
    let s = start;
    for (const cell of solveSlide(spec)) s = slideAt(s, cell)!;
    expect(slideSolved(s)).toBe(true);
  });

  it("only slides tiles next to the gap", () => {
    const s = { size: 3, tiles: [1, 2, 3, 4, 5, 6, 7, 8, 0] };
    expect(slideAt(s, 0)).toBeNull();
    expect(slideAt(s, 7)!.tiles).toEqual([1, 2, 3, 4, 5, 6, 7, 0, 8]);
  });

  it("scrambles lights from a dark board so they can always be switched off", () => {
    for (const seed of ["l1", "l2", "l3"]) {
      const spec = specFor("lights", seed, "normal");
      let s = newLights(spec.seed, spec.size, spec.scramble);
      expect(lightsSolved(s)).toBe(false);
      for (const cell of solveLights(spec)) s = pressLight(s, cell)!;
      expect(lightsSolved(s)).toBe(true);
    }
  });

  it("asks for more at each difficulty", () => {
    expect(GAME_TABLE.easy["2048"].target).toBeLessThan(GAME_TABLE.normal["2048"].target);
    expect(GAME_TABLE.normal["2048"].target).toBeLessThan(GAME_TABLE.hard["2048"].target);
    expect(GAME_TABLE.normal["2048"].target).toBe(512);
  });
});

describe("sweet swap", () => {
  it("deals the same board from a seed, with no line of three and at least one swap", () => {
    const a = newSweets("candy-1", 7);
    expect(newSweets("candy-1", 7).cells).toEqual(a.cells);
    expect(newSweets("candy-2", 7).cells).not.toEqual(a.cells);
    expect(sweetMatches(a.cells, 7).size).toBe(0);
    expect(Array.from({ length: 98 }, (_, m) => swapSweets(a, m)).some(Boolean)).toBe(true);
  });

  it("only swaps neighbours that line something up, then scores, drops and refills deterministically", () => {
    const s = newSweets("candy-3", 7);
    expect(sweetSwapCells(7, 6 * 2)).toBeNull(); // the last column has no right neighbour
    expect(sweetSwapCells(7, 48 * 2 + 1)).toBeNull();
    expect(sweetMove(7, 3, 4)).toBe(6);
    expect(sweetMove(7, 10, 3)).toBe(7);
    expect(sweetMove(7, 6, 7)).toBeNull(); // end of one row and start of the next are not neighbours
    const moves = Array.from({ length: 98 }, (_, m) => m);
    expect(moves.filter((m) => !sweetSwapCells(7, m) || swapSweets(s, m) === null).length).toBeGreaterThan(50);
    const m = moves.find((x) => swapSweets(s, x))!;
    const a = swapSweets(s, m)!;
    expect(a).toEqual(swapSweets(s, m));
    expect(a.state.score).toBeGreaterThanOrEqual(30);
    expect(a.state.moves).toBe(1);
    expect(a.steps[0]!.cleared.length).toBeGreaterThanOrEqual(3);
    expect(a.state.cells.every((k) => k >= 0 && k < 6)).toBe(true);
  });

  it("describes each round of a swap so it can be animated: cleared, fallen and new sweets, and the points", () => {
    let s = newSweets("candy-steps", 7);
    let chains = 0;
    for (let turn = 0; turn < 40; turn++) {
      const m = Array.from({ length: 98 }, (_, x) => x).find((x) => swapSweets(s, x))!;
      const [a, b] = sweetSwapCells(7, m)!;
      const res = swapSweets(s, m)!;
      let cells = s.cells.slice();
      [cells[a], cells[b]] = [cells[b]!, cells[a]!];
      for (const step of res.steps) {
        expect(new Set(step.cleared)).toEqual(sweetMatches(cells, 7));
        expect(step.from.filter((f) => f === -1)).toHaveLength(step.cleared.length);
        step.from.forEach((f, i) => {
          if (f === -1) return;
          expect(step.cells[i]).toBe(cells[f]);
          expect(f % 7).toBe(i % 7); // straight down
          expect(f).toBeLessThanOrEqual(i);
        });
        cells = step.cells;
      }
      if (!res.reshuffled) expect(res.state.cells).toEqual(cells);
      expect(res.state.score - s.score).toBe(res.steps.reduce((sum, x) => sum + x.gained, 0));
      if (res.steps.length > 1) chains++;
      s = res.state;
    }
    expect(chains).toBeGreaterThan(0);
  });

  it("is winnable by a player who only sees the board, at every difficulty, and replays", () => {
    let wins = 0;
    for (let g = 0; g < 40; g++) {
      const spec = specFor("sweets", `sweets-${g}`, "normal");
      const { moves, score } = playSweets(spec);
      if (score < spec.target) continue;
      wins++;
      const times = humanTimes(moves.length, `t${g}`).map((t) => t * 10); // a person looks a while before each swap
      expect(verifyAttempt(spec, { moves, times }, times.at(-1)! + 1000)).toMatchObject({ ok: true });
    }
    expect(wins).toBeGreaterThanOrEqual(26); // about 78 %
    const hard = Array.from({ length: 40 }, (_, g) => specFor("sweets", `sweets-${g}`, "hard"));
    expect(hard.filter((spec) => playSweets(spec).score >= spec.target).length).toBeGreaterThanOrEqual(12); // about 47 %
  });

  it("refuses more swaps than allowed and swaps that line nothing up", () => {
    const spec = { ...specFor("sweets", "sweets-limit", "normal"), target: 1_000_000 };
    const { moves } = playSweets({ ...spec, scramble: 40 });
    const times = humanTimes(moves.length).map((t, i) => t + i * 2000);
    expect(verifyAttempt(spec, { moves, times }, times.at(-1)! + 1000)).toMatchObject({ ok: false, reason: "bad_input" });
    const s = newSweets(spec.seed, spec.size);
    const dud = Array.from({ length: 98 }, (_, m) => m).find((m) => sweetSwapCells(7, m) && !swapSweets(s, m))!;
    expect(verifyAttempt(spec, { moves: [dud], times: [40_000] }, 41_000)).toMatchObject({ ok: false, reason: "bad_input" });
  });
});

describe("verifyAttempt", () => {
  const small2048: GameSpec = { ...specFor("2048", "verify-seed", "easy"), target: 64, minSeconds: 5 };
  const won = play2048(small2048);

  it("accepts a replayed win with human timing", () => {
    expect(won.best).toBeGreaterThanOrEqual(64);
    const times = humanTimes(won.moves.length);
    const v = verifyAttempt(small2048, { moves: won.moves, times }, times.at(-1)! + 500);
    expect(v).toMatchObject({ ok: true, moves: won.moves.length, result: 64 });
  });

  it("replays instead of trusting: a short record doesn't reach the goal", () => {
    const moves = won.moves.slice(0, 10);
    const v = verifyAttempt(small2048, { moves, times: humanTimes(moves.length) }, 60_000);
    expect(v).toMatchObject({ ok: false, reason: "not_finished" });
    expect(maxTile(new2048(small2048.seed))).toBeLessThan(64);
  });

  it("refuses impossible moves, mismatched records and out-of-order times", () => {
    const lights = specFor("lights", "v-lights", "easy");
    const press = solveLights(lights);
    expect(verifyAttempt(lights, { moves: [...press, 99], times: humanTimes(press.length + 1) }, 1e7)).toMatchObject({ ok: false, reason: "bad_input" });
    expect(verifyAttempt(lights, { moves: press, times: humanTimes(press.length - 1) }, 1e7)).toMatchObject({ ok: false, reason: "bad_input" });
    expect(verifyAttempt(small2048, { moves: ["U", "X"], times: [1000, 1300] }, 1e7)).toMatchObject({ ok: false, reason: "bad_input" });
    const times = humanTimes(won.moves.length).reverse();
    expect(verifyAttempt(small2048, { moves: won.moves, times }, 1e7)).toMatchObject({ ok: false, reason: "bad_input" });
  });

  it("refuses wins faster than a person, machine-regular timing and more time than has passed", () => {
    const fast = humanTimes(won.moves.length, "fast", MIN_GAP_MS - 10);
    expect(verifyAttempt({ ...small2048, minSeconds: 0 }, { moves: won.moves, times: fast }, 1e7)).toMatchObject({ ok: false, reason: "too_fast" });
    const quick = humanTimes(won.moves.length);
    expect(verifyAttempt({ ...small2048, minSeconds: 3600 }, { moves: won.moves, times: quick }, 1e7)).toMatchObject({ ok: false, reason: "too_fast" });
    const metronome = humanTimes(won.moves.length, "robot", 250);
    expect(verifyAttempt(small2048, { moves: won.moves, times: metronome }, 1e7)).toMatchObject({ ok: false, reason: "robotic" });
    const times = humanTimes(won.moves.length);
    expect(verifyAttempt(small2048, { moves: won.moves, times }, times.at(-1)! - 10_000)).toMatchObject({ ok: false, reason: "time_mismatch" });
  });
});
