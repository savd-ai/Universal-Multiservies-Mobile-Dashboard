// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginScreen } from "@/features/auth/login-screen";

// The sign-in page: Google comes first when it is configured (one click; "Continue as <email>" once this browser has
// used it), email and password stay available below, and without Google the page is just the form.

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }), usePathname: () => "/login", useSearchParams: () => new URLSearchParams() }));

const view = (props: Partial<Parameters<typeof LoginScreen>[0]>) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LoginScreen googleSignIn={false} {...props} />
    </QueryClientProvider>,
  );

afterEach(cleanup);

describe("LoginScreen", () => {
  it("puts one-click Google sign-in above the email form and keeps the destination", () => {
    view({ googleSignIn: true, next: "/budget?tab=plans" });
    const google = screen.getByRole("link", { name: "Continue with Google" });
    expect(google.getAttribute("href")).toBe("/api/auth/google/start?next=%2Fbudget%3Ftab%3Dplans");
    expect(google.compareDocumentPosition(screen.getByLabelText("Email")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Use another Google account" })).toBeNull();
    // the email field doesn't grab focus (and open a phone keyboard) when Google is the quick way in
    expect(document.activeElement).not.toBe(screen.getByLabelText("Email"));
  });

  it("offers the remembered Google account, and another account through Google's picker", () => {
    view({ googleSignIn: true, googleAccount: "lee@savd.ai" });
    expect(screen.getByRole("link", { name: "Continue as lee@savd.ai" }).getAttribute("href")).toBe("/api/auth/google/start");
    expect(screen.getByRole("link", { name: "Use another Google account" }).getAttribute("href")).toBe("/api/auth/google/start?choose=1");
  });

  it("shows only the email form when Google sign-in is not configured", () => {
    view({ googleSignIn: false, googleAccount: "lee@savd.ai" });
    expect(screen.queryByRole("link", { name: /Google|Continue as/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText("Email"));
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });
});
