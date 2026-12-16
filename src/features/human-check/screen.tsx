"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Eyebrow, Headline, Logo } from "@/components/brand/brand";
import { Button } from "@/components/ui/button";
import { ApiError, request } from "@/lib/api/client";
import type { ChallengeResponse, VerifyChallengeResponse } from "@/lib/domain/contracts/human-check";
import { GAME_LABELS, type GameKind } from "@/lib/domain/human-check/games";
import { useAntiTamper } from "./anti-tamper";
import { Game2048, LightsOut, SlidePuzzle, type GameProps } from "./games";

// The human check: a pop-up minigame (2048 half the time, otherwise a slide puzzle or lights out) shown instead of
// every page — sign-in, setup and invite included — until this browser has won one. The root layout renders only
// this screen while the check is due, so there is nothing behind it to uncover; the server replays the moves before
// it sets the pass, and every API refuses until then.

type Phase = "loading" | "playing" | "checking" | "won" | "failed" | "stuck" | "error";
type Challenge = NonNullable<ChallengeResponse["challenge"]>;

const GAMES: Record<GameKind, (p: GameProps) => React.ReactNode> = { "2048": Game2048, slide: SlidePuzzle, lights: LightsOut };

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
    setPhase("playing");
  }, []);

  const deal = useCallback(
    async (skip?: GameKind) => {
      setPhase("loading");
      setMessage(null);
      try {
        const res = await request<ChallengeResponse>("/api/human-check", { method: "POST", body: skip ? { skip } : {} });
        setAntiTamper(res.antiTamper);
        setHours(res.hours);
        if (!res.required || !res.challenge) {
          window.location.reload(); // passed in another tab, or the check was turned off
          return;
        }
        setChallenge(res.challenge);
        begin();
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
        setPhase("won");
        window.setTimeout(() => window.location.reload(), 900);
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

  return (
    <div ref={root} data-human-check className="fixed inset-0 z-50 overflow-y-auto bg-page text-fg">
      {/* decoration only: the dashboard is not on this page until the game is won */}
      <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden opacity-60">
        <div className="absolute -top-32 -left-24 size-[420px] rounded-full bg-teal-t blur-3xl" />
        <div className="absolute -right-24 -bottom-40 size-[480px] rounded-full bg-warn-t blur-3xl" />
      </div>
      <div className="relative flex min-h-dvh items-center justify-center px-4 py-8">
        <div role="dialog" aria-modal="true" aria-labelledby="human-check-title" aria-describedby="human-check-prompt" className="flex w-full max-w-[520px] flex-col gap-5 rounded-card border border-line bg-card p-5 shadow-card sm:p-7">
          <div className="flex items-baseline gap-3">
            <Logo size={22} />
            <span className="font-mono text-meta tracking-meta text-faint uppercase">Ads Intelligence</span>
          </div>
          <div className="flex flex-col gap-3">
            <Eyebrow>Security check</Eyebrow>
            <div id="human-check-title">
              <Headline text="Win a game to *unlock*" size={32} />
            </div>
            <p id="human-check-prompt" className="m-0 text-[14px] leading-relaxed text-muted">
              Pass the game to unlock the dashboard. It keeps automated visitors out.{hours ? ` A win lasts ${hours} hours in this browser.` : ""}
            </p>
          </div>

          {label && challenge && Game ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-display text-lg font-semibold tracking-title">{label.title}</div>
                <div className="font-mono text-meta tracking-meta text-muted uppercase">
                  <Clock startedAt={startedAt} running={playing} />
                </div>
              </div>
              <div className="flex flex-col gap-1 text-[13px]">
                <p className="m-0 font-semibold text-fg">{label.goal(challenge.spec)}</p>
                <p className="m-0 text-muted">{label.howTo}</p>
              </div>
              <Game key={`${challenge.id}:${round}`} spec={challenge.spec} active={playing} onMove={onMove} onWin={() => void submit()} onStuck={() => setPhase("stuck")} />
            </div>
          ) : (
            <div className="flex aspect-square w-full max-w-[360px] items-center justify-center self-center rounded-card border border-line bg-input text-sm text-muted">
              {phase === "error" ? "No game loaded" : "Dealing a game…"}
            </div>
          )}

          <div role="status" aria-live="polite" className="min-h-[20px] text-[13px]">
            {phase === "checking" ? <span className="text-muted">Checking your game…</span> : null}
            {phase === "won" ? <span className="font-semibold text-accent">Unlocked — opening the page…</span> : null}
            {phase === "stuck" ? <span className="text-fg">No moves left. Try again or pick another game.</span> : null}
            {(phase === "failed" || phase === "error") && message ? <span className="text-crit">{message}</span> : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {phase === "failed" || phase === "error" ? (
              <Button variant="accent" onClick={() => void deal()}>
                New game
              </Button>
            ) : (
              <Button variant="outline" disabled={!challenge || phase === "checking" || phase === "won" || phase === "loading"} onClick={begin}>
                Restart
              </Button>
            )}
            <Button variant="ghost" disabled={phase === "checking" || phase === "won" || phase === "loading"} onClick={() => void deal(kind)}>
              Another game
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
