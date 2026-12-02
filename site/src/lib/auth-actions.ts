// Client-side auth actions (the deferred-login seam). The server resolves the
// viewer from the Neon Auth session (see server/src/auth/neon-auth.ts); the
// client initiates sign-in/sign-out AND hands the JWT to the API.
//
// We use Neon's official SDK (@neondatabase/neon-js). `createInternalNeonAuth`
// returns `{ adapter, getJWTToken }`: `adapter` is the Better Auth vanilla
// client (sign-in is `adapter.signIn.social({ provider })`, sign-out is
// `adapter.signOut()`, and `adapter.useSession` is the session nanostore), and
// `getJWTToken()` is the SDK's single-source-of-truth accessor for the signed
// JWT (see "the bearer is the JWT" below). We use the internal factory rather
// than `createAuthClient` because the latter returns ONLY `.adapter` and drops
// `getJWTToken` — leaving no supported way to read the JWT.
// Going live is setting one env var (VITE_NEON_AUTH_URL) to the project's Neon
// Auth URL — the full URL shown in the Neon console, including its path, e.g.
// https://ep-….neonauth.<region>.aws.neon.tech/<db>/auth. Until it's set the
// client is undefined and the "Sign in" affordance is hidden.
//
// The session cookie: deployed builds talk to Neon Auth through the site's own
// `/auth` rewrite (site/scripts/gen-vercel-config.mjs), never its origin directly.
// Called on its own origin, Neon Auth's session cookie is a third-party cookie,
// which Safari, Firefox, Brave, and Chrome incognito block: the OAuth verifier
// admits the user once, then the next getSession (reload, new tab, JWT expiry)
// finds no session and the gate asks them to sign in again.
//
// Why the API gets a *bearer token*, not that cookie: the Function behind `/api`
// verifies Neon Auth JWTs and has no access to Better Auth sessions. So we read the JWT client-side and send it as `Authorization: Bearer`
// on every RPC; the server verifies it via JWKS (server/src/auth/neon-auth.ts).
//
// The bearer IS the signed JWT (Better Auth's `set-auth-jwt`), not the opaque
// session token. The Neon Auth adapter installs a Better Auth `onSuccess` hook
// that OVERWRITES `session.token` with the `set-auth-jwt` header value, and
// `getJWTToken()` returns exactly that injected JWT. We call `getJWTToken()`
// (the documented accessor) rather than reaching into `getSession().session.token`
// so we don't depend on that injection as an undocumented implementation detail.
//
// Locally, sign-in is unnecessary — the dev persona (x-dev-persona, picked in
// the StatusMenu / AccessGate) stands in for a real login; signOut drops it.

import { BetterAuthVanillaAdapter } from "@neondatabase/neon-js";
import { createInternalNeonAuth } from "@neondatabase/neon-js/auth";
import { setDevPersona } from "./dev-persona";

/** The Neon Auth URL (full, incl. path), or undefined until provisioned. */
function authUrl(): string | undefined {
  return import.meta.env.VITE_NEON_AUTH_URL || undefined;
}

// One shared NeonAuth instance, created lazily so an unconfigured bundle
// constructs nothing.
let neonAuth: ReturnType<typeof makeNeonAuth> | undefined;
function makeNeonAuth(url: string) {
  // Deployed builds go through the same-origin `/auth` proxy so the session
  // cookie is first-party (see "the session cookie" above); dev has no proxy.
  const base = import.meta.env.DEV ? url : `${window.location.origin}/auth`;
  return createInternalNeonAuth(base, { adapter: BetterAuthVanillaAdapter() });
}
function neonAuthInstance() {
  const url = authUrl();
  if (!url) return undefined;
  neonAuth ??= makeNeonAuth(url);
  return neonAuth;
}

/** The Better Auth vanilla client (signIn / signOut / getSession / useSession). */
function authClient() {
  return neonAuthInstance()?.adapter;
}

/** True when a sign-in destination is configured (gates the "Sign in" affordance). */
export function canSignIn(): boolean {
  return authUrl() !== undefined;
}

/**
 * The one-time query param Neon Auth appends to the OAuth callback URL. While it
 * is in `window.location`, the SDK bypasses its session cache and re-sends the
 * spent verifier on every getSession, so it must leave the URL once the session
 * resolves. The SDK strips it with history.replaceState, which React Router
 * doesn't observe, so the next setSearchParams writes it straight back.
 */
export const SESSION_VERIFIER_PARAM = "neon_auth_session_verifier";

/** The Better Auth session store (a nanostores atom), or undefined if unconfigured. */
function sessionStore() {
  return authClient()?.useSession;
}

/**
 * Subscribe to session changes; fires immediately with the current value and on
 * every hydration/sign-in/out. Returns an unsubscribe fn (no-op when unconfigured).
 * AuthProvider uses this to know when the session has resolved so it can enable
 * the getViewer query only once a bearer is actually available.
 */
export function subscribeSession(listener: () => void): () => void {
  const store = sessionStore();
  if (!store) {
    listener();
    return () => {};
  }
  return store.subscribe(() => listener());
}

/** True once the session store has finished its initial hydration (data or null). */
export function sessionResolved(): boolean {
  const store = sessionStore();
  if (!store) return true; // unconfigured → resolved-as-anonymous, don't block.
  return store.get()?.isPending === false;
}

/**
 * The current Neon Auth JWT, or null when signed out / unconfigured. Not cached
 * here: the SDK caches the session until the JWT's `exp` and then re-reads it
 * from the auth-origin session cookie, minting a fresh JWT. A cache of our own
 * would outlive the JWT and send an expired bearer (resolved as anonymous).
 */
export async function sessionToken(): Promise<string | null> {
  const instance = neonAuthInstance();
  if (!instance) return null;
  // Any error / no session → null: the request goes out anonymous.
  return (await instance.getJWTToken().catch(() => null)) ?? null;
}

/**
 * Start the hosted GitHub sign-in flow, carrying a return-to URL so Neon Auth
 * lands the user back where they were after the session is set. No-op when
 * unconfigured (the "Sign in" control is hidden in that case anyway).
 */
export async function signIn(): Promise<void> {
  const c = authClient();
  if (!c) return;
  const callback = new URL(window.location.href);
  callback.searchParams.delete(SESSION_VERIFIER_PARAM);
  await c.signIn.social({ provider: "github", callbackURL: callback.href });
}

/**
 * Sign out via the SDK (clears the session), then reload so the viewer query
 * re-resolves. When unconfigured (local dev / not yet provisioned) there is no
 * session to clear, so we just reload.
 */
export async function signOut(): Promise<void> {
  if (import.meta.env.DEV) {
    // The dev "session" is the mock persona the transport sends (dev-persona.ts).
    setDevPersona("anon");
    window.location.reload();
    return;
  }
  const c = authClient();
  if (c) await c.signOut();
  window.location.reload();
}
