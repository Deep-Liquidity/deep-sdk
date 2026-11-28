/**
 * DEEP Social, Phase 2 (docs/SOCIAL.md): feed (posts, comments, likes, shared trades) and
 * group chats. Same service, auth, safety rules and realtime as Phase 1 (social.ts).
 */
import type { Attachment, Conversation, Page, ProfileCard } from "./social.js";
import type { ThesisFacts } from "./social-wave3.js";
export declare const POST_MAX = 500;
export declare const COMMENT_MAX = 300;
export declare const GROUP_NAME_MAX = 40;
export declare const GROUP_MEMBERS_MAX = 50;
export declare const POST_ATTACHMENTS_MAX = 4;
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
export interface CreateGroup {
    name: string;
    wallets: string[];
}
export interface GroupInfo {
    name: string;
    admins: string[];
}
/** A group conversation carries its name and admins. */
export type GroupConversation = Conversation & {
    kind: "group";
    group: GroupInfo;
};
export type FeedEvent = {
    type: "comment";
    comment: Comment;
} | {
    type: "comment-deleted";
    postId: string;
    id: string;
} | {
    type: "likes";
    postId: string;
    likes: number;
}
/** The post was removed (by its author or a moderator). */
 | {
    type: "post-deleted";
    postId: string;
};
export type FeedPage = Page<Post>;
