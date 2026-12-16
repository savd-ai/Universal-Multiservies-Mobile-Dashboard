import { describe, expect, it } from "vitest";
import { guideFor } from "@/features/human-check/guides";
import { specFor, sweetMatches, type GameKind } from "@/lib/domain/human-check/games";

// Every walkthrough demo is a legal little board: pieces stay on it, one per cell, keep their identity, and the demo
// ends the way its text says.

const KINDS: GameKind[] = ["2048", "sweets", "slide", "lights"];
const guide = (kind: GameKind) => guideFor(specFor(kind, "guide", "normal"));
const values = (items: { cell: number; v: number; gone?: boolean }[], size: number) => {
  const out = Array<number>(size * size).fill(0);
  for (const i of items) if (!i.gone) out[i.cell] = i.v;
  return out;
};

describe("walkthroughs", () => {
  it.each(KINDS)("%s: four steps of valid frames", (kind) => {
    const steps = guide(kind);
    expect(steps).toHaveLength(4);
    for (const step of steps) {
      const cells = step.size * step.size;
      expect(step.title && step.text).toBeTruthy();
      expect(step.frames.length).toBeGreaterThan(1);
      for (const f of step.frames) {
        const here = f.items.filter((i) => !i.gone).map((i) => i.cell);
        expect(new Set(here).size, `${step.title}: one piece per cell`).toBe(here.length);
        expect(new Set(f.items.map((i) => i.id)).size).toBe(f.items.length);
        for (const c of [...f.items.map((i) => i.cell), ...(f.hand === undefined ? [] : [f.hand])]) expect(c >= 0 && c < cells).toBe(true);
      }
    }
  });

  it("names the goal of the game being played", () => {
    expect(guide("2048")[3]!.title).toContain("512");
    expect(guideFor(specFor("2048", "g", "hard"))[3]!.title).toContain("1024");
    expect(guide("2048")[3]!.frames.at(-1)!.items.some((i) => i.v === 512 && !i.gone)).toBe(true);
    expect(guide("sweets")[3]!.title).toBe("Score 1,300 in 20 swaps");
    expect(guide("slide")[3]!.title).toContain("1 to 15");
  });

  it("2048 demos keep the sum when tiles merge", () => {
    const sum = (items: { v: number; gone?: boolean }[]) => items.reduce((a, i) => a + (i.gone ? 0 : i.v), 0);
    for (const step of guide("2048").slice(1)) for (const f of step.frames) expect(sum(f.items)).toBe(sum(step.frames[0]!.items));
  });

  it("sweet demos clear real lines, and the settled boards have none", () => {
    const [, lines, chains] = guide("sweets");
    const b = (f: { items: { cell: number; v: number; gone?: boolean }[] }) => values(f.items.map((i) => ({ ...i, gone: false })), 4);
    const gone = (f: { items: { cell: number; gone?: boolean }[] }) => new Set(f.items.filter((i) => i.gone).map((i) => i.cell));
    expect(sweetMatches(b(lines!.frames[0]!), 4).size).toBe(0);
    expect(gone(chains!.frames[1]!)).toEqual(sweetMatches(b(chains!.frames[1]!), 4));
    expect(gone(chains!.frames[3]!)).toEqual(sweetMatches(b(chains!.frames[2]!), 4));
    expect(chains!.frames[4]!.items).toHaveLength(16);
    expect(sweetMatches(b(chains!.frames[4]!), 4).size).toBe(0);
  });

  it("slide and lights demos end solved", () => {
    expect(values(guide("slide")[3]!.frames.at(-1)!.items, 3)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
    expect(values(guide("slide")[1]!.frames.at(-1)!.items, 3).slice(0, 3)).toEqual([1, 2, 3]);
    for (const step of guide("lights").slice(2)) expect(values(step.frames.at(-1)!.items, 3).every((v) => v === 0)).toBe(true);
    // "press right below each light that is on" really is what the demo does
    const chase = guide("lights")[2]!.frames.filter((f) => f.hand !== undefined);
    for (const f of chase) expect(values(f.items, 3)[f.hand! - 3]).toBe(1);
  });
});
