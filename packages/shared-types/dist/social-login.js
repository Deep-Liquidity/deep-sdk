export const LOGIN_PROVIDERS = ["google", "x", "apple", "email"];
export const OAUTH_PROVIDERS = ["google", "x", "apple"];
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
export function realtimeUser(id) {
    return id.startsWith(ACCOUNT_ID_PREFIX) ? `acct_${id.slice(ACCOUNT_ID_PREFIX.length)}` : id;
}
/** True for an account id (no wallet linked); false for a wallet. */
export function isAccountId(id) {
    return new RegExp(ACCOUNT_ID_PATTERN).test(id);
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
/** The raw nonce of a native Apple sign-in: 43–128 base64url chars (like the OAuth verifier). */
export const APPLE_NONCE_PATTERN = OAUTH_VERIFIER_PATTERN;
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
// Me (social.ts) gains `identities` and `walletLinked` (only ever sent to the owner).
// AuthSession from any sign-in: `wallet` is the account's id (a wallet or an account id).
//# sourceMappingURL=social-login.js.map