"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eyebrow, Logo } from "@/components/brand/brand";
import { ApiError, request } from "@/lib/api/client";
import type { ChallengeResponse, VerifyChallengeResponse } from "@/lib/domain/contracts/human-check";
import { GAME_LABELS, type GameKind } from "@/lib/domain/human-check/games";
import { useAntiTamper } from "./anti-tamper";
import { Game2048, LightsOut, SlidePuzzle, SweetSwap, type GameProps } from "./games";
import { Confetti } from "./pieces";
import { Walkthrough } from "./walkthrough";
import "./candy.css";

// The human check: a pop-up minigame (a browser's first game is 2048, its second Sweet swap, then any of 2048, Sweet
// swap, a slide puzzle or lights out) shown instead of
// every page — sign-in, setup and invite included — until this browser has won one. The root layout renders only
// this screen while the check is due, so there is nothing behind it to uncover; the server replays the moves before
// it sets the pass, and every API refuses until then.

type Phase = "loading" | "guide" | "playing" | "checking" | "won" | "failed" | "stuck" | "error";
type Challenge = NonNullable<ChallengeResponse["challenge"]>;

const GAMES: Record<GameKind, (p: GameProps) => React.ReactNode> = { "2048": Game2048, sweets: SweetSwap, slide: SlidePuzzle, lights: LightsOut };

/** games won in this browser (picks the first two games: 2048, then Sweet swap) */
const WINS_KEY = "savd-human-wins";
function readWins(): number {
  try {
    return Math.max(0, Math.floor(Number(window.localStorage.getItem(WINS_KEY)) || 0));
  } catch {
    return 0;
  }
}
function countWin(): void {
  try {
    window.localStorage.setItem(WINS_KEY, String(readWins() + 1));
  } catch {
    // private mode: the next game is random
  }
}

/** games whose walkthrough was already shown in this browser */
const GUIDES_KEY = "savd-human-guides";
function guideSeen(kind: GameKind): boolean {
  try {
    return (window.localStorage.getItem(GUIDES_KEY) ?? "").split(",").includes(kind);
  } catch {
    return false;
  }
}
function markGuideSeen(kind: GameKind): void {
  try {
    if (!guideSeen(kind)) window.localStorage.setItem(GUIDES_KEY, [window.localStorage.getItem(GUIDES_KEY), kind].filter(Boolean).join(","));
  } catch {
    // private mode: the walkthrough shows again next time
  }
}

const errorText = (err: unknown) => (err instanceof ApiError ? err.message : "Couldn't reach the server. Try again.");

function Clock({ startedAt, running }: { startedAt: number; running: boolean }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setT(Date.now() - startedAt), 500);
    return () => window.clearInterval(id);
  }, [startedAt, running]);
  const s = Math.max(0, Math.floor(t / 1000));
  return (
    <span className="tabular-nums">
      {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
    </span>
  );
}

export function HumanCheckScreen() {
  const root = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [antiTamper, setAntiTamper] = useState(false);
  const [hours, setHours] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [help, setHelp] = useState(false);
  const moves = useRef<(string | number)[]>([]);
  const times = useRef<number[]>([]);
  const started = useRef(0);

  useAntiTamper(root, antiTamper);

  const begin = useCallback(() => {
    moves.current = [];
    times.current = [];
    const t = Date.now();
    started.current = t;
    setStartedAt(t);
    setRound((r) => r + 1);
    setMessage(null);
    setHelp(false);
    setPhase("playing");
  }, []);

  const deal = useCallback(
    async (skip?: GameKind) => {
      setPhase("loading");
      setMessage(null);
      try {
        const res = await request<ChallengeResponse>("/api/human-check", { method: "POST", body: skip ? { skip } : { wins: readWins() } });
        setAntiTamper(res.antiTamper);
        setHours(res.hours);
        if (!res.required || !res.challenge) {
          window.location.reload(); // passed in another tab, or the check was turned off
          return;
        }
        setChallenge(res.challenge);
        if (guideSeen(res.challenge.spec.kind)) begin();
        else setPhase("guide"); // the board is dealt and the clock starts once the walkthrough is closed
      } catch (err) {
        setMessage(errorText(err));
        setPhase("error");
      }
    },
    [begin],
  );

  useEffect(() => {
    // first deal after mount (the browser decides when the board appears; the server only times the result)
    const id = window.setTimeout(() => void deal(), 0);
    return () => window.clearTimeout(id);
  }, [deal]);

  const onMove = (move: string | number) => {
    moves.current.push(move);
    times.current.push(Date.now() - started.current);
  };

  const submit = async () => {
    if (!challenge) return;
    setPhase("checking");
    try {
      const res = await request<VerifyChallengeResponse>("/api/human-check/verify", { body: { id: challenge.id, moves: moves.current, times: times.current } });
      if (res.ok) {
        countWin();
        setPhase("won");
        window.setTimeout(() => window.location.reload(), 1600);
      } else {
        setMessage(res.message);
        setPhase("failed");
      }
    } catch (err) {
      setMessage(errorText(err));
      setPhase("failed");
    }
  };

  const kind = challenge?.spec.kind;
  const label = kind ? GAME_LABELS[kind] : null;
  const Game = kind ? GAMES[kind] : null;
  const playing = phase === "playing";
  const explaining = playing && help;
  const locked = phase === "checking" || phase === "won" || phase === "loading";
  // a board may still be playing its last animation when another game is asked for: that result is void
  const onEnd = (won: boolean) => {
    if (!playing) return;
    setHelp(false);
    if (won) void submit();
    else setPhase("stuck");
  };

  return (
    <div ref={root} data-human-check className="hc-root fixed inset-0 z-50 overflow-y-auto">
      {/* decoration only: the dashboard is not on this page until the game is won */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="hc-blob -top-24 -left-20 size-[380px] bg-[#ff7ab8]" />
        <div className="hc-blob top-1/3 -right-24 size-[420px] bg-[#ff5fd2] [animation-delay:-5s]" />
        <div className="hc-blob -bottom-32 left-1/4 size-[460px] bg-[#38e8ff] [animation-delay:-9s]" />
        <div className="hc-blob -right-16 -bottom-24 size-[300px] bg-[#ffb347] [animation-delay:-3s]" />
      </div>
      {phase === "won" ? <Confetti /> : null}
      <div className="relative flex min-h-dvh items-center justify-center px-4 py-8">
        <div role="dialog" aria-modal="true" aria-labelledby="human-check-title" aria-describedby="human-check-prompt" className="hc-glass flex w-full max-w-[540px] flex-col gap-5 p-5 sm:p-7">
          <div className="flex items-baseline gap-3">
            <Logo size={22} />
            <span className="font-mono text-meta tracking-meta text-faint uppercase">Ads Intelligence</span>
          </div>
          <div className="flex flex-col gap-3">
            <Eyebrow>Security check</Eyebrow>
            <h1 id="human-check-title" className="hc-title m-0 font-display text-[32px] leading-[1.1] font-bold tracking-title">
              Win a game to <em className="font-serif font-normal text-accent">unlock</em>
            </h1>
            <p id="human-check-prompt" className="m-0 text-[14px] leading-relaxed text-muted">
              Pass the game to unlock the dashboard. It keeps automated visitors out.{hours ? ` A win lasts ${hours} hours in this browser.` : ""}
            </p>
          </div>

          {label && challenge && Game ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="hc-title font-display text-xl font-bold tracking-title">{label.title}</div>
                {phase === "guide" ? null : (
                  <div className="hc-chip font-mono text-[13px]">
                    <Clock key={round} startedAt={startedAt} running={playing} />
                  </div>
                )}
              </div>
              {phase === "guide" ? (
                <Walkthrough
                  key={challenge.id}
                  spec={challenge.spec}
                  first
                  onDone={() => {
                    markGuideSeen(challenge.spec.kind);
                    begin();
                  }}
                />
              ) : (
                <>
                  {explaining ? <Walkthrough spec={challenge.spec} first={false} onDone={() => setHelp(false)} /> : null}
                  {/* the board stays mounted behind the walkthrough: the game goes on where it was */}
                  <div className={explaining ? "hidden" : "flex flex-col gap-4"}>
                    <div className="flex flex-col gap-1 text-[13px]">
                      <p className="m-0 font-semibold text-fg">{label.goal(challenge.spec)}</p>
                      <p className="m-0 text-muted">{label.howTo}</p>
                    </div>
                    <Game key={`${challenge.id}:${round}`} spec={challenge.spec} active={playing && !help} onMove={onMove} onWin={() => onEnd(true)} onStuck={() => onEnd(false)} />
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="hc-board flex aspect-square w-full max-w-[380px] items-center justify-center self-center text-sm text-muted">
              {phase === "error" ? "No game loaded" : "Dealing a game…"}
            </div>
          )}

          <div role="status" aria-live="polite" className="min-h-[20px] text-[13px]">
            {phase === "checking" ? <span className="text-muted">Checking your game…</span> : null}
            {phase === "won" ? <span className="font-bold text-accent">Sweet! Unlocked — opening the page…</span> : null}
            {phase === "stuck" ? <span className="font-semibold">No moves left. Try again or pick another game.</span> : null}
            {(phase === "failed" || phase === "error") && message ? <span className="font-semibold text-crit">⚠ {message}</span> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {phase === "failed" || phase === "error" ? (
              <button type="button" className="hc-btn hc-btn-candy" onClick={() => void deal()}>
                New game
              </button>
            ) : phase === "guide" || explaining ? null : (
              <button type="button" className="hc-btn hc-btn-candy" disabled={!challenge || locked} onClick={begin}>
                Restart
              </button>
            )}
            {playing && !help ? (
              <button type="button" className="hc-btn hc-btn-glass" onClick={() => setHelp(true)}>
                How to play
              </button>
            ) : null}
            <button type="button" className="hc-btn hc-btn-glass" disabled={locked} onClick={() => void deal(kind)}>
              Another game
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
