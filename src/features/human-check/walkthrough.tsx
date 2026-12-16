"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui/cn";
import { GAME_LABELS, type Dir, type GameKind, type GameSpec } from "@/lib/domain/human-check/games";
import { guideFor, type DemoFrame, type DemoItem, type GuideStep } from "./guides";
import { Board, Slot, Sweet, Tile2048, calm, numberTileStyle } from "./pieces";

// "How to play", step by step: one sentence or two and a small board that shows it, in a loop. It opens by itself the
// first time a game comes up in this browser (the game's clock starts afterwards) and from the "How to play" button.

const KEYS: [Dir, string][] = [
  ["L", "←"],
  ["U", "↑"],
  ["D", "↓"],
  ["R", "→"],
];

function Piece({ kind, item, target }: { kind: GameKind; item: DemoItem; target: number }) {
  if (kind === "2048") return <Tile2048 value={item.v} className={cn(item.gone ? undefined : "hc-merge", item.v >= target && "hc-goal")} />;
  if (kind === "sweets") return <Sweet kind={item.v} className={item.gone ? "hc-clear" : item.drop ? "hc-drop" : "hc-pop"} style={item.drop ? ({ "--drop": item.drop } as React.CSSProperties) : undefined} />;
  if (kind === "slide") {
    return (
      <div className={cn("hc-tile hc-face", item.cell === item.v - 1 && "hc-home")} style={numberTileStyle(item.v)}>
        {item.v}
      </div>
    );
  }
  return <div key={item.v} className={cn("hc-face hc-flip", item.v ? "hc-light-on" : "hc-light-off")} />;
}

function Demo({ kind, step, target }: { kind: GameKind; step: GuideStep; target: number }) {
  const [at, setAt] = useState({ frame: 0, loop: 0 });
  const [running, setRunning] = useState(() => !calm());
  const frame: DemoFrame = step.frames[at.frame]!;
  useEffect(() => {
    if (!running) return;
    const id = window.setTimeout(() => setAt((a) => (a.frame + 1 < step.frames.length ? { ...a, frame: a.frame + 1 } : { frame: 0, loop: a.loop + 1 })), frame.ms ?? 1100);
    return () => window.clearTimeout(id);
  }, [running, at, frame.ms, step.frames.length]);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-full max-w-[230px]">
        <div role="img" aria-label={`Animation: ${step.title}`}>
          <Board size={step.size} gap={6}>
            {Array.from({ length: step.size * step.size }, (_, i) => (
              <Slot key={i} cell={i} size={step.size} className="hc-hole" />
            ))}
            <div key={at.loop} className={cn("absolute inset-0", kind === "sweets" && "overflow-hidden rounded-[14px]")}>
              {frame.items.map((item) => (
                <Slot key={item.id} cell={item.cell} size={step.size} ms={300} z={item.gone ? 1 : 2}>
                  <div className={cn("size-full", frame.shake?.includes(item.cell) && "hc-shake")}>
                    <Piece kind={kind} item={item} target={target} />
                  </div>
                </Slot>
              ))}
            </div>
            {frame.hand !== undefined ? (
              <Slot cell={frame.hand} size={step.size} ms={300} z={4}>
                <span className="hc-hand" />
              </Slot>
            ) : null}
          </Board>
          {frame.note ? (
            <div key={`${at.loop}:${at.frame}`} className="hc-note" style={{ fontSize: 24 }}>
              {frame.note}
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex min-h-[36px] items-center gap-2">
        {kind === "2048"
          ? KEYS.map(([dir, label]) => (
              <span key={dir} aria-hidden className="hc-key" data-down={frame.dir === dir}>
                {label}
              </span>
            ))
          : null}
        <button type="button" className="hc-btn hc-btn-glass min-h-[34px] px-3.5 text-[12px]" onClick={() => setRunning((r) => !r)}>
          {running ? "Pause" : "Play"}
          <span className="sr-only"> animation</span>
        </button>
      </div>
    </div>
  );
}

export function Walkthrough({ spec, first, onDone }: { spec: GameSpec; first: boolean; onDone: () => void }) {
  const steps = guideFor(spec);
  const [i, setI] = useState(0);
  const step = steps[i]!;
  const last = i === steps.length - 1;
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => next.current?.focus({ preventScroll: true }), []);
  const done = first ? "Start playing" : "Back to the game";
  return (
    <section aria-label={`How to play ${GAME_LABELS[spec.kind].title}`} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-bold">
          How to play · step {i + 1} of {steps.length}
        </span>
        <span aria-hidden className="flex gap-1.5">
          {steps.map((s, k) => (
            <span key={s.title} className="hc-dot" data-on={k === i} />
          ))}
        </span>
      </div>
      <div key={i} className="hc-guide flex flex-col gap-4">
        <Demo kind={spec.kind} step={step} target={spec.target} />
      </div>
      <div aria-live="polite" className="flex min-h-[92px] flex-col gap-1 text-center">
        <h2 className="hc-title m-0 font-display text-lg font-bold">{step.title}</h2>
        <p className="m-0 text-[14px] leading-relaxed text-muted">{step.text}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className="hc-btn hc-btn-glass" disabled={i === 0} onClick={() => setI(i - 1)}>
          Back
        </button>
        <button ref={next} type="button" className="hc-btn hc-btn-candy" onClick={() => (last ? onDone() : setI(i + 1))}>
          {last ? done : "Next"}
        </button>
        {last ? null : (
          <button type="button" className="hc-btn hc-btn-glass" onClick={onDone}>
            {first ? "Skip" : done}
          </button>
        )}
      </div>
    </section>
  );
}
