import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { humanPassLooksValid, proxy } from "@/proxy";

// The proxy's quick look at the human-check pass: pages without an unexpired pass cookie are rewritten to the game
// (the signature is checked by layouts and API routes), API routes are left to route().

const pass = (exp: number) => `${exp}.abcdEFGH1234.${"s".repeat(43)}`;

afterEach(() => vi.unstubAllEnvs());

describe("proxy human check", () => {
  it("reads the pass format and expiry", () => {
    expect(humanPassLooksValid(pass(Date.now() + 60_000))).toBe(true);
    expect(humanPassLooksValid(pass(Date.now() - 1))).toBe(false);
    expect(humanPassLooksValid("garbage")).toBe(false);
    expect(humanPassLooksValid(undefined)).toBe(false);
  });

  it("rewrites every page — the sign-in page included — to the game until there is a pass", () => {
    vi.stubEnv("HUMAN_CHECK", "on");
    for (const path of ["/overview", "/login", "/setup", "/"]) {
      const res = proxy(new NextRequest(`http://localhost:3000${path}`));
      expect(res.headers.get("x-middleware-rewrite")).toBe("http://localhost:3000/human-check");
    }
    const api = proxy(new NextRequest("http://localhost:3000/api/status"));
    expect(api.headers.get("x-middleware-rewrite")).toBeNull();
    const withPass = proxy(new NextRequest("http://localhost:3000/login", { headers: { cookie: `savd-human=${pass(Date.now() + 60_000)}` } }));
    expect(withPass.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("leaves pages alone when HUMAN_CHECK is off or not set (the default)", () => {
    vi.stubEnv("HUMAN_CHECK", "off");
    expect(proxy(new NextRequest("http://localhost:3000/login")).headers.get("x-middleware-rewrite")).toBeNull();
    vi.stubEnv("HUMAN_CHECK", "");
    expect(proxy(new NextRequest("http://localhost:3000/login")).headers.get("x-middleware-rewrite")).toBeNull();
  });
});
