/**
 * Social login (owner decisions 2026-10-22): sign in to DEEP Social with Google, X, Apple or an
 * email code, without a wallet; link a wallet later.
 *
 * Accounts. Every DEEP Social account has one id, sent where the API says `wallet`:
 *   - a wallet account's id is its wallet (base58), exactly as before;
 *   - an account opened with Google / X / Apple / email has an ACCOUNT id (`acct:` + 26
 *     base32 chars, ACCOUNT_ID_PATTERN) until it links a wallet.
 * Linking a wallet (POST /v1/me/wallet/verify) RENAMES the account to that wallet everywhere in
 * DEEP Social (profile, follows, messages, posts, sessions, everything keyed by it), in one
 * transaction, and returns a new session; the old id and its sessions stop working. A wallet
 * that already has a DEEP Social account can't be linked (409 `wallet_has_account`): sign in
 * with that wallet and link Google / X / Apple / email to it instead.
 *
 * Without a wallet (owner: "read only until wallet"): browse, follow, DM, groups, feed posts,
 * comments, likes and reactions work. Anything tied to a token needs a linked wallet: writing in
 * a token's chat, posts that tag a token (thesis / $mentions), speaking in a token's voice room,
 * copy alerts, signals and referral codes. Those answer 403
 * `{error:"forbidden", reason:"wallet_required"}` for an account id. Holder badges, trades and
 * positions never exist for an account id (nothing is looked up on chain for it).
 *
 * Identities. An account can sign in with up to one identity per provider (google, x, apple,
 * email) plus its wallet. (provider, subject) is unique across DEEP: an identity belongs to
 * exactly one account. Emails are private: never in a public profile, a public API response
 * other than the owner's own GET /v1/me, logs or notifications.
 *
 * Providers without server configuration are off; clients show only GET /v1/auth/providers.
 */
export type LoginProvider = "google" | "x" | "apple" | "email";
export const LOGIN_PROVIDERS: readonly LoginProvider[] = ["google", "x", "apple", "email"];
/** The providers that sign in through a browser redirect (OAuth 2 / OpenID Connect). */
export type OAuthProvider = Exclude<LoginProvider, "email">;
export const OAUTH_PROVIDERS: readonly OAuthProvider[] = ["google", "x", "apple"];

/** `acct:` + 26 lowercase base32 chars (16 random bytes). Never valid base58, never a wallet. */
export const ACCOUNT_ID_PREFIX = "acct:";
export const ACCOUNT_ID_PATTERN = "^acct:[a-z2-7]{26}$";
/** A DEEP Social id as a route parameter: a wallet or an account id. */
export const SOCIAL_ID_PATTERN = "^(?:[1-9A-HJ-NP-Za-km-z]{32,44}|acct:[a-z2-7]{26})$";

/**
 * The Centrifugo user (connection `sub`) of a DEEP Social id: the wallet itself, or for an
 * account id `acct_` + its 26 chars (a ":" in a channel name would read as a namespace). The
 * user's channel is `user#<realtimeUser(id)>` (RealtimeToken.userChannel).
 */
export function realtimeUser(id: string): string {
  return id.startsWith(ACCOUNT_ID_PREFIX) ? `acct_${id.slice(ACCOUNT_ID_PREFIX.length)}` : id;
}

/** True for an account id (no wallet linked); false for a wallet. */
export function isAccountId(id: string): boolean {
  return new RegExp(ACCOUNT_ID_PATTERN).test(id);
}

// ── Which sign-in methods are on ────────────────────────────────────────────────────────
// GET /v1/auth/providers → AuthProviders   (public)
export interface AuthProviders {
  /** Configured on this server, in display order. The wallet is always available. */
  providers: LoginProvider[];
}

// ── Email code ──────────────────────────────────────────────────────────────────────────
// POST /v1/auth/email/start  {email}        → 204   Always 204 (never says whether the email
//   has an account). Sends a 6-digit code valid EMAIL_CODE_TTL_MS; a new code replaces the old.
//   Limits: EMAIL_CODE_PER_HOUR per address, plus the per-IP auth limit. Email via Resend.
// POST /v1/auth/email/verify {email, code}  → AuthSession   Opens the account on first use.
//   Wrong code: 401 `invalid_code`; after EMAIL_CODE_MAX_TRIES wrong tries the code is spent.
export const EMAIL_CODE_TTL_MS = 10 * 60_000;
export const EMAIL_CODE_MAX_TRIES = 5;
export const EMAIL_CODE_PER_HOUR = 5;
export interface EmailStart {
  email: string;
}
export interface EmailVerify {
  email: string;
  /** 6 digits. */
  code: string;
}

// ── Google / X / Apple (browser redirect, PKCE + state, bound to the client) ───────────
// Client binding (2026-10-21, against login CSRF and link CSRF): before each redirect the
// client makes a random `verifier` (OAUTH_VERIFIER_PATTERN; at least 32 random bytes,
// base64url) and keeps it (web: sessionStorage, per flow; app: in memory for the auth
// session). It sends `binding = base64url(sha256(verifier))` (OAUTH_BINDING_PATTERN) to …/start
// and the verifier to …/exchange or …/identities/confirm. A code that comes back without a
// stored verifier was not started here: the client ignores it (never sends it) and cleans the
// URL.
// GET /v1/auth/oauth/:provider/start?return=<url>&binding=<b>[&link=<linkTicket>]  → 302
//   `return`: where the browser lands afterwards. Allowed: https pages on DEEP's domains
//   (deepliquidity.fun, SIGNIN_DOMAINS and their subdomains) and the app's `deep://auth`.
//   Anything else: 400 `invalid_return`. `binding` is required (400 without it).
// GET|POST /v1/auth/oauth/:provider/callback   (the provider calls this; Apple POSTs)
//   → 302 to `return` with a URL fragment:
//       #deep_login=<one-time code>       signed in: exchange it below (single use, 2 minutes)
//       #deep_link=<one-time code>        link flow: confirm it with POST /v1/me/identities/
//                                          confirm (single use, 2 minutes); nothing is linked
//                                          before that
//       #deep_login_error=<OAuthError>     nothing happened
// POST /v1/auth/oauth/exchange {code, verifier} → AuthSession   401 `invalid_code` when the
//   code is unknown, spent or expired, or its binding is not sha256(verifier); the code is
//   spent either way. 403 `{error:"forbidden", reason:"banned"}` for a banned identity (so
//   does every other sign-in and link call; docs/SOCIAL.md "Banned identities").
// POST /v1/auth/apple/native {identityToken, fullName?, nonce?} → AuthSession   (iOS Sign in
//   with Apple sheet; the token's audience is the app's bundle id; no binding: the token comes
//   straight from the OS. The app makes a random `nonce`, hands its SHA-256 (lowercase hex) to
//   the sheet and sends the raw nonce here; the server requires the token's `nonce` claim to be
//   that hash, so a token captured elsewhere cannot be replayed into a DEEP session. 401
//   `invalid_token` when the claim is missing or differs; with the server's
//   APPLE_REQUIRE_NONCE=on also for a request without a nonce.)
export const OAUTH_EXCHANGE_TTL_MS = 2 * 60_000;
/** The client's secret for one redirect: 43–128 base64url chars (like RFC 7636's verifier). */
export const OAUTH_VERIFIER_PATTERN = "^[A-Za-z0-9_-]{43,128}$";
/** base64url(sha256(verifier)), unpadded: 43 chars. */
export const OAUTH_BINDING_PATTERN = "^[A-Za-z0-9_-]{43}$";
export type OAuthError =
  | "cancelled" // the user said no at the provider
  | "expired" // the state was too old or already used
  | "provider" // the provider failed or sent something invalid
  // link flow, now answered by POST /v1/me/identities/confirm (409), never in a fragment:
  | "identity_taken" // this identity already belongs to another account
  | "already_linked"; // the account already has an identity of this provider
export interface OAuthExchange {
  code: string;
  /** The verifier whose sha256 was the start's `binding`. */
  verifier: string;
}
/** POST /v1/me/identities/confirm: a `#deep_link` code and the flow's verifier. */
export interface OAuthLinkConfirm {
  code: string;
  verifier: string;
}
/** The raw nonce of a native Apple sign-in: 43–128 base64url chars (like the OAuth verifier). */
export const APPLE_NONCE_PATTERN = OAUTH_VERIFIER_PATTERN;
export interface AppleNative {
  identityToken: string;
  /**
   * Apple sends the name only on the first sign-in. The server keeps it on the identity and
   * makes it the display name of a profile made without one (never shown otherwise).
   */
  fullName?: string;
  /**
   * The raw nonce this sign-in was requested with (APPLE_NONCE_PATTERN); the sheet got
   * sha256(nonce) as lowercase hex, which Apple put in the token's `nonce` claim. Always sent
   * by current apps; a token without the matching claim is refused.
   */
  nonce?: string;
}

// ── Signed in: identities, linking, wallet ──────────────────────────────────────────────
// GET    /v1/me → Me, now with `identities` and `walletLinked` (below)
// POST   /v1/me/identities/link-ticket {provider: OAuthProvider} → LinkTicket
//          then open GET /v1/auth/oauth/:provider/start?return=…&binding=…&link=<ticket>
// POST   /v1/me/identities/confirm {code, verifier} → Me   (OAuthLinkConfirm) links the
//          identity of a `#deep_link` code, only for the account the ticket was made for and
//          only with the flow's verifier: otherwise 403 `{error:"forbidden",
//          reason:"link_mismatch"}` and the code is spent. 401 `invalid_code` (unknown, spent
//          or expired), 409 `identity_taken`, 409 `already_linked`.
// POST   /v1/me/identities/email/start  {email}       → 204
// POST   /v1/me/identities/email/verify {email, code} → Me    (409 identity_taken)
// DELETE /v1/me/identities/:provider                  → Me
//          409 `last_sign_in` when it is the only way left to sign in (no wallet, no other)
// POST   /v1/me/wallet/challenge {wallet}             → AuthChallenge  (same message as sign-in)
// POST   /v1/me/wallet/verify    {nonce, signature}   → AuthSession    (account renamed to the
//          wallet; 409 `wallet_has_account`, 409 `wallet_already_linked` for a wallet account)
export const LINK_TICKET_TTL_MS = 5 * 60_000;
export interface LinkTicket {
  ticket: string;
  expiresAt: string;
}
export interface LinkedIdentity {
  provider: LoginProvider;
  /** What the owner recognises it by: the email, or "@handle" on X; null when unknown. */
  label: string | null;
  linkedAt: string;
}
// Me (social.ts) gains `identities` and `walletLinked` (only ever sent to the owner).
// AuthSession from any sign-in: `wallet` is the account's id (a wallet or an account id).
