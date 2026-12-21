import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChallengeResponse } from "@/lib/domain/contracts/human-check";
import { setClockForTests } from "@/lib/server/clock";
import { resetHumanCheck } from "@/lib/server/human-check/service";
import { resetServerState, restoreServerState } from "../analytics/helpers";
import { humanTimes, solveLights } from "./solvers";

// The human check end to end: every API (sign-in included) refuses until the browser wins a game, the server replays
// the record, a challenge is single-use and bound to its browser, and the signed pass cookie lasts HUMAN_CHECK_HOURS.

vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), connection: async () => undefined }));
const health = await import("@/app/api/health/route");
const status = await import("@/app/api/status/route");
const login = await import("@/app/api/auth/login/route");
const deal = await import("@/app/api/human-check/route");
const verify = await import("@/app/api/human-check/verify/route");

const base = "http://localhost:3000";
const UA = "Mozilla/5.0 (Macintosh) TestBrowser/1.0";
let ip = 0; // a fresh client per request: the game routes are rate limited per client (challenges are bound to the UA)
const headers = (cookie?: string, ua = UA) => ({ "user-agent": ua, "x-real-ip": `10.0.${Math.floor(++ip / 250)}.${ip % 250}`, ...(cookie ? { cookie } : {}) });
const get = (path: string, cookie?: string, ua?: string) => new Request(`${base}${path}`, { headers: headers(cookie, ua) });
const post = (path: string, body: unknown, cookie?: string, ua?: string) => new Request(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers(cookie, ua) }, body: JSON.stringify(body) });

const t0 = Date.parse("2026-12-16T09:00:00Z");
let clock = t0;

/** Deal until lights out comes up (skipping 2048 deals slide or lights). */
async function dealLights(ua?: string): Promise<NonNullable<ChallengeResponse["challenge"]>> {
  for (let i = 0; i < 40; i++) {
    const res: ChallengeResponse = await (await deal.POST(post("/api/human-check", { skip: "2048" }, undefined, ua))).json();
    expect(res.required).toBe(true);
    if (res.challenge!.spec.kind === "lights") return res.challenge!;
  }
  throw new Error("no lights deal");
}

function winRecord(spec: NonNullable<ChallengeResponse["challenge"]>["spec"]) {
  const moves = solveLights(spec);
  // spread the presses so the record is longer than the game's minimum time
  const times = humanTimes(moves.length).map((t, i) => t + i * Math.ceil((spec.minSeconds * 1000) / moves.length));
  return { moves, times };
}

/** Win a game and return the pass cookie ("savd-human=…"). */
async function win(ua?: string): Promise<string> {
  const challenge = await dealLights(ua);
  const record = winRecord(challenge.spec);
  clock = t0 + record.times.at(-1)! + 2000;
  const res = await verify.POST(post("/api/human-check/verify", { id: challenge.id, ...record }, undefined, ua));
  expect(await res.json()).toEqual({ ok: true });
  const setCookie = res.headers.get("set-cookie")!;
  expect(setCookie).toMatch(/^savd-human=[^;]+; Path=\/; HttpOnly; SameSite=Lax; Max-Age=43200/);
  return setCookie.split(";")[0]!;
}

beforeEach(() => {
  resetServerState();
  resetHumanCheck();
  clock = t0;
  setClockForTests(() => new Date(clock));
  vi.stubEnv("HUMAN_CHECK", "on");
  vi.stubEnv("HUMAN_CHECK_DIFFICULTY", "easy");
});
afterEach(() => {
  setClockForTests(undefined);
  restoreServerState();
});

describe("human check", () => {
  it("refuses every API — sign-in included — until the browser wins, then lets it through", async () => {
    const refused = await status.GET(get("/api/status"));
    expect(refused.status).toBe(403);
    expect((await refused.json()).error.details).toMatchObject({ reason: "human_check_required" });
    const signIn = await login.POST(post("/api/auth/login", { email: "someone@example.test", password: "whatever-password" }));
    expect((await signIn.json()).error.details).toMatchObject({ reason: "human_check_required" });
    expect((await health.GET(get("/api/health"))).status).toBe(200); // load balancers stay out of it

    const pass = await win();
    expect((await status.GET(get("/api/status", pass))).status).toBe(200);
    const again: ChallengeResponse = await (await deal.POST(post("/api/human-check", {}, pass))).json();
    expect(again).toMatchObject({ required: false, challenge: null });
  });

  it("binds the pass to the browser, refuses a forged one and keeps the signing key in the store", async () => {
    const pass = await win();
    expect((await status.GET(get("/api/status", pass, "Another browser/2.0"))).status).toBe(403);
    const [exp, nonce, sig] = pass.slice("savd-human=".length).split(".");
    const longer = `savd-human=${Number(exp) + 86_400_000}.${nonce}.${sig}`;
    expect((await status.GET(get("/api/status", longer))).status).toBe(403);
    resetHumanCheck(); // a restart: the key comes back from the store
    expect((await status.GET(get("/api/status", pass))).status).toBe(200);
  });

  it("asks again after HUMAN_CHECK_HOURS", async () => {
    vi.stubEnv("HUMAN_CHECK_HOURS", "2");
    const challenge = await dealLights();
    const record = winRecord(challenge.spec);
    clock = t0 + record.times.at(-1)! + 2000;
    const pass = (await verify.POST(post("/api/human-check/verify", { id: challenge.id, ...record }))).headers.get("set-cookie")!.split(";")[0]!;
    expect((await status.GET(get("/api/status", pass))).status).toBe(200);
    clock += 2 * 3_600_000 + 1000;
    expect((await status.GET(get("/api/status", pass))).status).toBe(403);
  });

  it("uses a challenge once, only from the browser it was dealt to, and judges the replay", async () => {
    const challenge = await dealLights();
    const record = winRecord(challenge.spec);
    clock = t0 + record.times.at(-1)! + 2000;
    expect((await verify.POST(post("/api/human-check/verify", { id: challenge.id, ...record }, undefined, "Another browser/2.0"))).status).toBe(404);
    const incomplete = await verify.POST(post("/api/human-check/verify", { id: challenge.id, moves: record.moves.slice(0, -1), times: record.times.slice(0, -1) }));
    expect(await incomplete.json()).toMatchObject({ ok: false, reason: "not_finished" });
    expect(incomplete.headers.get("set-cookie")).toBeNull();
    // the failed record used the challenge up: the winning record now needs a new game
    expect((await verify.POST(post("/api/human-check/verify", { id: challenge.id, ...record }))).status).toBe(404);
  });

  it("rejects a win that claims more time than has passed", async () => {
    const challenge = await dealLights();
    const record = winRecord(challenge.spec);
    clock = t0 + 1000;
    const res = await (await verify.POST(post("/api/human-check/verify", { id: challenge.id, ...record }))).json();
    expect(res).toMatchObject({ ok: false, reason: "time_mismatch" });
  });

  it("deals 2048 first, Sweet swap second, then any game", async () => {
    const first: ChallengeResponse = await (await deal.POST(post("/api/human-check", { wins: 0 }))).json();
    expect(first.challenge!.spec.kind).toBe("2048");
    const second: ChallengeResponse = await (await deal.POST(post("/api/human-check", { wins: 1 }))).json();
    expect(second.challenge!.spec.kind).toBe("sweets");
    const other: ChallengeResponse = await (await deal.POST(post("/api/human-check", { skip: "2048" }))).json();
    expect(other.challenge!.spec.kind).not.toBe("2048");
  });

  it("is skipped when HUMAN_CHECK=off or not set (the default)", async () => {
    vi.stubEnv("HUMAN_CHECK", "off");
    expect((await status.GET(get("/api/status"))).status).toBe(200);
    vi.stubEnv("HUMAN_CHECK", "");
    expect((await status.GET(get("/api/status"))).status).toBe(200);
  });
});
