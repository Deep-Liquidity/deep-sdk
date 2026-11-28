/**
 * DEEP Social, Phase 2 (docs/SOCIAL.md): feed (posts, comments, likes, shared trades) and
 * group chats. Same service, auth, safety rules and realtime as Phase 1 (social.ts).
 */
import type { Attachment, Conversation, Page, ProfileCard } from "./social.js";
import type { ThesisFacts } from "./social-wave3.js";

export const POST_MAX = 500;
export const COMMENT_MAX = 300;
export const GROUP_NAME_MAX = 40;
export const GROUP_MEMBERS_MAX = 50;
export const POST_ATTACHMENTS_MAX = 4;

// ── Posts ───────────────────────────────────────────────────────────────────────────────
// GET  /v1/feed?cursor                      → Page<Post>  (signed in: people I follow + me,
//                                                          newest first; blocked authors hidden)
// GET  /v1/feed/global?cursor               → Page<Post>  (everyone; signed out allowed)
// GET  /v1/tokens/:mint/posts?cursor        → Page<Post>  (posts attaching that token)
// GET  /v1/profiles/:handle/posts?cursor    → Page<Post>
// POST /v1/posts  CreatePost                → Post         (idempotent per clientId)
// GET  /v1/posts/:id                        → Post
// DELETE /v1/posts/:id                      → 204          (author or DEEP moderator)
// POST   /v1/posts/:id/like                 → 204          DELETE /v1/posts/:id/like → 204
// Reports reuse POST /v1/reports with target {kind: "post", id} or {kind: "comment", id}.
// Shipped in wave 3 (docs/SOCIAL.md "Wave 3"); a post with a `trade` attachment is a thesis.
export interface Post {
  id: string;
  author: ProfileCard;
  body: string;
  /** Token and trade cards load live from the main API, never a snapshot. */
  attachments: Attachment[];
  likes: number;
  comments: number;
  /**
   * Distinct viewers, each counted once per 24 h (POST /v1/posts/:id/view, token-social.ts).
   */
  views?: number;
  likedByMe: boolean;
  createdAt: string;
  deletedAt: string | null;
  /**
   * The http(s) URLs in `body` that clients may render as clickable links (DEEP hosts and the
   * short allowlist). Any other URL stays plain text.
   */
  links?: string[];
  /**
   * Set when the post is a thesis: the attached trade's facts as the indexer recorded them
   * (the server verified the trade belongs to the author). Wave 3.
   */
  thesis?: ThesisFacts;
}
export interface CreatePost {
  body: string;
  attachments?: Attachment[];
  clientId: string;
}

// ── Comments ────────────────────────────────────────────────────────────────────────────
// GET  /v1/posts/:id/comments?cursor        → Page<Comment> (oldest first)
// POST /v1/posts/:id/comments CreateComment → Comment
// DELETE /v1/posts/:id/comments/:cid        → 204 (comment author, post author, or moderator)
export interface Comment {
  id: string;
  postId: string;
  author: ProfileCard;
  body: string;
  /** One level of replies only. */
  replyTo: string | null;
  createdAt: string;
  deletedAt: string | null;
}
export interface CreateComment {
  body: string;
  replyTo?: string | null;
  clientId: string;
}

// ── Group chats (Conversation.kind = "group") ───────────────────────────────────────────
// POST   /v1/groups CreateGroup              → Conversation  (members must allow DMs from the
//                                                            creator under their privacy setting)
// PATCH  /v1/groups/:id {name}               → Conversation  (admins)
// POST   /v1/groups/:id/members {wallets}    → Conversation  (admins)
// DELETE /v1/groups/:id/members/:wallet      → 204           (admins, or the member leaving)
// POST   /v1/groups/:id/admins/:wallet       → 204           (admins)
// Messages, read receipts and the realtime channel are the DM ones: dm:<id>.
export interface CreateGroup {
  name: string;
  wallets: string[];
}
export interface GroupInfo {
  name: string;
  admins: string[];
}
/** A group conversation carries its name and admins. */
export type GroupConversation = Conversation & { kind: "group"; group: GroupInfo };

// ── Notifications added in Phase 2 ──────────────────────────────────────────────────────
// Notification.kind gains "like" | "comment" | "group-invite"; room = "post:<id>" for the
// first two. Realtime: "post:<id>" carries comment and like-count events.
export type FeedEvent =
  | { type: "comment"; comment: Comment }
  | { type: "comment-deleted"; postId: string; id: string }
  | { type: "likes"; postId: string; likes: number }
  /** The post was removed (by its author or a moderator). */
  | { type: "post-deleted"; postId: string };

export type FeedPage = Page<Post>;
