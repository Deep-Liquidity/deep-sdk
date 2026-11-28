// ── Prediction polls ────────────────────────────────────────────────────────────────────
// One open poll per token at a time, created by the token's creator or a DEEP moderator, or
// automatically by the service when a curve crosses 50% depth ("Graduates within 24 h?").
// Resolution is automatic from chain state (graduation time) or by a moderator for free-text
// polls. Everyone with a profile may vote once; votes are final.
// GET  /v1/tokens/:mint/poll                 → Poll | null
// POST /v1/tokens/:mint/poll  CreatePoll     → Poll   (creator / moderator)
// POST /v1/polls/:id/vote {option}           → Poll   (one vote per wallet, final)
// POST /v1/polls/:id/resolve {option}        → Poll   (moderator; auto-resolved polls refuse)
// GET  /v1/polls/:id                         → Poll
// GET  /v1/me/points                         → Points
// Channel: "token:<mint>" gets {type:"poll", poll} on create, vote counts (throttled) and resolve.
export const POLL_OPTIONS_MAX = 4;
export const POLL_QUESTION_MAX = 120;
export const POLL_POINTS_WIN = 10;
/** Longest option label of a custom poll. */
export const POLL_OPTION_MAX = 40;
/** A custom poll stays open 1..POLL_HOURS_MAX hours. */
export const POLL_HOURS_MAX = 168;
/** Curve depth (tokens sold / curve supply, bps) at which the automatic poll opens. */
export const POLL_AUTO_DEPTH_BPS = 5_000;
/** The automatic poll: question, option ids and lifetime. */
export const POLL_AUTO = {
    question: "Graduates within 24 h?",
    options: [
        { id: "yes", label: "Yes" },
        { id: "no", label: "No" },
    ],
    hours: 24,
};
/** A custom poll still unresolved this many days after it closed expires without a result. */
export const POLL_EXPIRE_DAYS = 7;
export const REFERRAL_WINDOWS = ["7d", "30d", "all"];
// ── Group chat extras (Conversation.kind = "group"; base contract in social-feed.ts) ────
// POST /v1/groups/:id/invite-link            → {url, expiresAt}   (admins; 7-day link)
// POST /v1/groups/join/:token                → Conversation       (anyone with a profile)
// POST /v1/groups/:id/mute {hours}           → 204                (member mutes the group;
//                                                                  0 unmutes; muted members
//                                                                  get no notification/push)
// An invite link is `${APP_URL}/groups/join/<token>`: the token is signed by the social API,
// names the group and the admin who made it, and works for GROUP_INVITE_DAYS days while that
// admin is still an admin. Joining needs a profile, no block between joiner and that admin,
// and a free seat (GROUP_MEMBERS_MAX). Errors: 403 forbidden (not-admin | not-member |
// blocked | dms-closed | dms-following-only | no-profile, with `wallet` naming the member
// when one is refused), 404 not_found, 409 group_full, 410 invite_expired, 400 invalid_invite.
export const GROUP_INVITE_DAYS = 7;
export const GROUP_MUTE_HOURS_MAX = 24 * 365;
//# sourceMappingURL=social-extras.js.map