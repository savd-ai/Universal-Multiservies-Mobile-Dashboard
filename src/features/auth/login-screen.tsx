"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/inputs";
import { useLogin, useMfaLogin } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { hardNavigate } from "@/lib/navigation";
import { AuthLayout, FormError } from "./auth-layout";

// Email + password, then (if turned on) the authenticator code or a recovery code. When AUTH_GOOGLE_CLIENT_ID/SECRET
// are set, Google comes first: one click on "Continue with Google" (or "Continue as <email>" once this browser has
// used Google sign-in, which skips Google's account picker). With 2FA on, Google's callback lands on ?step=2fa and
// the challenge travels in an HttpOnly cookie (challenge "" here).

const message = (err: unknown) => (err instanceof ApiError ? err.message : err ? "Something went wrong. Try again." : null);

/** Google's "G" mark (its sign-in branding asks for the multi-colour logo on the button). */
function GoogleMark() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 48 48" className="shrink-0">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function GoogleSignIn({ next, account }: { next?: string; account: string | null }) {
  const [leaving, setLeaving] = useState(false);
  const href = (choose: boolean) => {
    const q = new URLSearchParams();
    if (next) q.set("next", next);
    if (choose) q.set("choose", "1");
    const s = q.toString();
    return `/api/auth/google/start${s ? `?${s}` : ""}`;
  };
  return (
    <div className="flex flex-col gap-2">
      <a
        href={href(false)}
        onClick={() => setLeaving(true)}
        aria-busy={leaving || undefined}
        className="inline-flex min-h-[42px] items-center justify-center gap-2.5 rounded-pill border border-line-strong bg-card px-4 py-[9px] text-[13px] font-semibold text-fg hover:border-tone/30 hover:opacity-100 aria-busy:opacity-70"
      >
        <GoogleMark />
        <span className="min-w-0 truncate">{leaving ? "Opening Google…" : account ? `Continue as ${account}` : "Continue with Google"}</span>
      </a>
      {account ? (
        <a href={href(true)} className="self-center text-xs text-muted underline-offset-2 hover:underline">
          Use another Google account
        </a>
      ) : null}
    </div>
  );
}

export function LoginScreen({ next, error, googleSignIn, googleAccount = null, codeStep = false }: { next?: string; error?: string; googleSignIn: boolean; googleAccount?: string | null; codeStep?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challenge, setChallenge] = useState<string | null>(codeStep ? "" : null);
  const [code, setCode] = useState("");
  const login = useLogin();
  const mfa = useMfaLogin();

  const go = (to?: string) => {
    hardNavigate(to || "/overview");
  };

  if (challenge !== null) {
    return (
      <AuthLayout eyebrow="Two-step verification" headline="One more *step*">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            mfa.mutate({ challenge: challenge || undefined, code: code.trim() }, { onSuccess: (r) => go(r.next) });
          }}
        >
          <p className="m-0 text-[13px] leading-[1.6] text-muted">Enter the 6-digit code from your authenticator app, or one of your recovery codes.</p>
          <Field label="Code">{(id) => <Input id={id} variant="field" value={code} onChange={(e) => setCode(e.target.value)} inputMode="text" autoComplete="one-time-code" autoFocus maxLength={9} required />}</Field>
          <FormError message={message(mfa.error)} />
          <Button type="submit" variant="brand" loading={mfa.isPending} className="justify-center">
            Verify
          </Button>
          <Button variant="link" className="self-start text-xs" onClick={() => (setChallenge(null), setCode(""))}>
            ← Use another account
          </Button>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout eyebrow="Sign in" headline="Welcome *back*">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate({ email, password, next }, { onSuccess: (r) => (r.mfa ? setChallenge(r.mfa.challenge) : go(r.next)) });
        }}
      >
        {googleSignIn ? (
          <>
            <GoogleSignIn next={next} account={googleAccount} />
            <div className="flex items-center gap-3 font-mono text-micro tracking-label text-faint uppercase" role="separator" aria-label="or sign in with email">
              <span aria-hidden className="h-px flex-1 bg-line" />
              <span aria-hidden>or with email</span>
              <span aria-hidden className="h-px flex-1 bg-line" />
            </div>
          </>
        ) : null}
        <Field label="Email">{(id) => <Input id={id} variant="field" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus={!googleSignIn} required />}</Field>
        <Field label="Password">{(id) => <Input id={id} variant="field" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />}</Field>
        <FormError message={message(login.error) ?? error ?? null} />
        <Button type="submit" variant="brand" loading={login.isPending} className="justify-center">
          Sign in
        </Button>
        <p className="m-0 text-xs leading-[1.6] text-muted-3">No account yet? Ask your SAVD contact or your organization&apos;s admin for an invite link. Forgot your password? They can send you a reset link.</p>
      </form>
    </AuthLayout>
  );
}
