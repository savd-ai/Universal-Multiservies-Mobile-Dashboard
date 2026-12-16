import "server-only";
import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import type { ChallengeResponse, VerifyChallengeRequest, VerifyChallengeResponse } from "@/lib/domain/contracts/human-check";
import { specFor, type GameKind, type GameSpec } from "@/lib/domain/human-check/games";
import { verifyAttempt } from "@/lib/domain/human-check/verify";
import { safeEqual } from "../auth/crypto";
import { cookieHeader, isSecureRequest, readCookie } from "../auth/sessions";
import { singleton } from "../cache";
import { now } from "../clock";
import { humanCheckConfig } from "../env/config";
import { AppError } from "../http/errors";
import { log } from "../log";
import { getGlobalStore } from "../store";

// The human check: before any page renders (sign-in, setup and invite pages included) and before any API answers,
// a visitor wins a random minigame. A win is a signed, HttpOnly cookie for this browser (HUMAN_CHECK_HOURS), keyed
// by a secret kept in the store. Challenges live in memory: single use, 30 minutes, bound to the browser that asked.
// The browser never decides: the server replays the moves from the seed (domain/human-check/verify.ts).

export const HUMAN_COOKIE = "savd-human";
const CHALLENGE_MS = 30 * 60_000;
const MAX_OPEN = 5000;
/** A browser's first game is 2048 and its second Sweet swap; after that 2048 and Sweet swap come up twice as often. */
const FIRST: readonly GameKind[] = ["2048", "sweets"];
const DEAL: readonly GameKind[] = ["2048", "2048", "sweets", "sweets", "slide", "lights"];

interface OpenChallenge {
  id: string;
  browser: string;
  spec: GameSpec;
  issuedAt: number;
}

const open = () => singleton("human-check:challenges", () => new Map<string, OpenChallenge>());

/** A short fingerprint of the browser (User-Agent) that passes and challenges are bound to. */
function browserId(userAgent: string | null | undefined): string {
  return createHash("sha256")
    .update(userAgent ?? "")
    .digest("base64url")
    .slice(0, 22);
}

async function signingKey(): Promise<Buffer> {
  const cache = singleton("human-check:key", () => ({ key: null as Buffer | null }));
  if (cache.key) return cache.key;
  const store = getGlobalStore().humanCheck;
  let { key } = await store.get();
  if (!key) {
    key = randomBytes(32).toString("base64url");
    await store.set({ key });
  }
  cache.key = Buffer.from(key, "base64url");
  return cache.key;
}

const sign = (key: Buffer, payload: string) => createHmac("sha256", key).update(payload).digest("base64url");

/** Whether a human-check cookie value is a valid, unexpired pass for this browser. */
export async function validPass(value: string | null | undefined, userAgent: string | null | undefined, at: Date = now()): Promise<boolean> {
  const parts = value?.split(".");
  if (!parts || parts.length !== 3) return false;
  const [exp, nonce, sig] = parts as [string, string, string];
  if (!/^\d{10,15}$/.test(exp) || Number(exp) <= at.getTime()) return false;
  return safeEqual(sig, sign(await signingKey(), `${exp}.${nonce}.${browserId(userAgent)}`));
}

/** Whether this request still has to win the game (HUMAN_CHECK on and no valid pass). */
export async function humanCheckDue(cookieHeaderValue: string | null | undefined, userAgent: string | null | undefined): Promise<boolean> {
  if (!humanCheckConfig().enabled) return false;
  return !(await validPass(readCookie(cookieHeaderValue, HUMAN_COOKIE), userAgent));
}

/** API paths that answer without a pass: the game itself, health checks, cron (bearer token), the dev mock platform. */
export function humanCheckExempt(pathname: string): boolean {
  return /^\/api\/(human-check(\/|$)|health$|cron\/|dev\/mock-platform\/)/.test(pathname);
}

function prune(t: number): void {
  for (const [id, c] of open()) if (t - c.issuedAt > CHALLENGE_MS) open().delete(id);
  while (open().size >= MAX_OPEN) open().delete(open().keys().next().value!);
}

/** `wins`: games this browser says it has won (localStorage; only picks the game, never makes it easier). */
export async function issueChallenge(req: Request, skip?: GameKind, wins?: number): Promise<ChallengeResponse> {
  const cfg = humanCheckConfig();
  const base = { difficulty: cfg.difficulty, hours: cfg.hours, antiTamper: cfg.antiTamper };
  if (!(await humanCheckDue(req.headers.get("cookie"), req.headers.get("user-agent")))) return { ...base, required: false, challenge: null };
  const t = now().getTime();
  prune(t);
  const preferred = !skip && wins !== undefined ? FIRST[wins] : undefined;
  const deck = DEAL.filter((k) => k !== skip);
  const kind = preferred ?? deck[randomInt(deck.length)]!;
  const challenge: OpenChallenge = { id: randomUUID(), browser: browserId(req.headers.get("user-agent")), spec: specFor(kind, randomUUID(), cfg.difficulty), issuedAt: t };
  open().set(challenge.id, challenge);
  return { ...base, required: true, challenge: { id: challenge.id, spec: challenge.spec, expiresAt: new Date(t + CHALLENGE_MS).toISOString() } };
}

/** Judge a finished game; on a win the response carries the pass cookie. */
export async function verifyChallenge(req: Request, body: VerifyChallengeRequest): Promise<Response> {
  const t = now().getTime();
  const browser = browserId(req.headers.get("user-agent"));
  const challenge = open().get(body.id);
  if (!challenge || challenge.browser !== browser || t - challenge.issuedAt > CHALLENGE_MS) {
    throw new AppError("NOT_FOUND", "This game has expired. Start a new one.");
  }
  open().delete(challenge.id); // single use: a failed or replayed record needs a new game
  const verdict = verifyAttempt(challenge.spec, { moves: body.moves, times: body.times }, t - challenge.issuedAt);
  if (!verdict.ok) {
    log.warn("Human check failed", { game: challenge.spec.kind, reason: verdict.reason });
    return Response.json({ ok: false, reason: verdict.reason, message: verdict.message } satisfies VerifyChallengeResponse);
  }
  const hours = humanCheckConfig().hours;
  const exp = String(t + hours * 3_600_000);
  const nonce = randomBytes(9).toString("base64url");
  const pass = `${exp}.${nonce}.${sign(await signingKey(), `${exp}.${nonce}.${browser}`)}`;
  log.info("Human check passed", { game: challenge.spec.kind, moves: verdict.moves, seconds: verdict.seconds });
  return Response.json({ ok: true } satisfies VerifyChallengeResponse, {
    headers: { "Set-Cookie": cookieHeader(HUMAN_COOKIE, pass, { maxAgeSec: hours * 3600, secure: isSecureRequest(req) }) },
  });
}

/** Test helper: forget open challenges and the cached key. */
export function resetHumanCheck(): void {
  open().clear();
  singleton("human-check:key", () => ({ key: null as Buffer | null })).key = null;
}
