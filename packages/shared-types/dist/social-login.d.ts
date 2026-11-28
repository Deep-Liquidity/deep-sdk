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
export declare const LOGIN_PROVIDERS: readonly LoginProvider[];
/** The providers that sign in through a browser redirect (OAuth 2 / OpenID Connect). */
export type OAuthProvider = Exclude<LoginProvider, "email">;
export declare const OAUTH_PROVIDERS: readonly OAuthProvider[];
/** `acct:` + 26 lowercase base32 chars (16 random bytes). Never valid base58, never a wallet. */
export declare const ACCOUNT_ID_PREFIX = "acct:";
export declare const ACCOUNT_ID_PATTERN = "^acct:[a-z2-7]{26}$";
/** A DEEP Social id as a route parameter: a wallet or an account id. */
export declare const SOCIAL_ID_PATTERN = "^(?:[1-9A-HJ-NP-Za-km-z]{32,44}|acct:[a-z2-7]{26})$";
/**
 * The Centrifugo user (connection `sub`) of a DEEP Social id: the wallet itself, or for an
 * account id `acct_` + its 26 chars (a ":" in a channel name would read as a namespace). The
 * user's channel is `user#<realtimeUser(id)>` (RealtimeToken.userChannel).
 */
export declare function realtimeUser(id: string): string;
/** True for an account id (no wallet linked); false for a wallet. */
export declare function isAccountId(id: string): boolean;
export interface AuthProviders {
    /** Configured on this server, in display order. The wallet is always available. */
    providers: LoginProvider[];
}
export declare const EMAIL_CODE_TTL_MS: number;
export declare const EMAIL_CODE_MAX_TRIES = 5;
export declare const EMAIL_CODE_PER_HOUR = 5;
export interface EmailStart {
    email: string;
}
export interface EmailVerify {
    email: string;
    /** 6 digits. */
    code: string;
}
export declare const OAUTH_EXCHANGE_TTL_MS: number;
/** The client's secret for one redirect: 43–128 base64url chars (like RFC 7636's verifier). */
export declare const OAUTH_VERIFIER_PATTERN = "^[A-Za-z0-9_-]{43,128}$";
/** base64url(sha256(verifier)), unpadded: 43 chars. */
export declare const OAUTH_BINDING_PATTERN = "^[A-Za-z0-9_-]{43}$";
export type OAuthError = "cancelled" | "expired" | "provider" | "identity_taken" | "already_linked";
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
export declare const APPLE_NONCE_PATTERN = "^[A-Za-z0-9_-]{43,128}$";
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
export declare const LINK_TICKET_TTL_MS: number;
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
