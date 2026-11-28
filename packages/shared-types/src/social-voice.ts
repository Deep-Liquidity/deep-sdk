/**
 * DEEP Social voice rooms (docs/SOCIAL.md "Voice"): one live audio room per token, hosted by the
 * token's creator (graduation watch parties). Media runs on DEEP's own LiveKit server
 * (Apache-2.0) at wss://voice.<DOMAIN>; the social API decides who may join and who may speak
 * and hands out short-lived LiveKit access tokens. Clients use livekit-client (web) or
 * @livekit/react-native (mobile) with the {url, token} of a VoiceJoin.
 *
 * Nothing is recorded: DEEP runs no LiveKit egress, and audio is never stored.
 */
import type { ProfileCard } from "./social.js";
import type { SignalLink } from "./social-signals.js";

/** LiveKit room name of a token's voice room. */
export const voiceRoomName = (mint: string) => `voice:${mint}`;

/** Defaults of the server settings VOICE_MAX_LISTENERS / VOICE_MAX_SPEAKERS. */
export const VOICE_DEFAULT_MAX_LISTENERS = 200;
export const VOICE_DEFAULT_MAX_SPEAKERS = 10;

/**
 * host: the token's creator (always may speak unless muted or banned). speaker: promoted by the
 * host or a DEEP moderator for this session. listener: everyone else (LiveKit grant
 * canPublish false).
 */
export type VoiceRole = "host" | "speaker" | "listener";

// ── Routes ──────────────────────────────────────────────────────────────────────────────
// GET    /v1/tokens/:mint/voice                     → VoiceRoomState     (public)
// POST   /v1/tokens/:mint/voice/join                → VoiceJoin          (signed in + profile)
// POST   /v1/tokens/:mint/voice/speakers/:wallet {speaker: boolean} → 204 (host or moderator)
// POST   /v1/tokens/:mint/voice/remove/:wallet      → 204                (host or moderator)
// DELETE /v1/tokens/:mint/voice                     → 204  close the room (host or moderator)
// POST   /v1/reports {target: {kind: "voice", mint, wallet}, reason}  (report a participant)
// Errors: 403 {reason: VoiceRefusal}, 409 not_live (promote/remove without an open room),
// 409 speakers_full, 503 voice_disabled | upstream_unavailable.

/** Why a join (or a promotion) is refused. */
export type VoiceRefusal =
  | "signed-out"
  | "no-profile"
  /** The host blocked this wallet. */
  | "blocked"
  /** The host or a moderator removed this wallet from the current session. */
  | "removed"
  /** The room already has VOICE_MAX_LISTENERS listeners (the host and speakers always fit). */
  | "full"
  /** Promotion only: the wallet is muted or banned by DEEP moderation. */
  | "muted"
  | "banned";

export type VoiceGate = { ok: true } | { ok: false; reason: VoiceRefusal };

/** POST /v1/tokens/:mint/voice/join */
export interface VoiceJoin {
  /** LiveKit signal URL, e.g. wss://voice.deepliquidity.fun */
  url: string;
  /** LiveKit access token (JWT): this room only, microphone only, no data channel. */
  token: string;
  /** "voice:<mint>" */
  room: string;
  role: VoiceRole;
  /**
   * The token's grant: canPublish (microphone). False for listeners and for a host or speaker
   * who is muted or banned. A promotion while connected is applied live by the server.
   */
  canSpeak: boolean;
  /** Connect before this time (ISO); a connected session is kept alive by LiveKit. */
  expiresAt: string;
}

/** One connected participant. `wallet` is the LiveKit identity. */
export interface VoiceParticipant extends ProfileCard {
  role: VoiceRole;
}

/** GET /v1/tokens/:mint/voice */
export interface VoiceRoomState {
  mint: string;
  room: string;
  /** The host started the room (joined it) and it has not ended. */
  live: boolean;
  /** The token's creator (a bare card when they have no profile). */
  host: ProfileCard;
  /** Whether the host is connected right now. */
  hostPresent: boolean;
  /** Connected host and speakers. */
  speakers: VoiceParticipant[];
  /** Connected listeners (count). */
  listeners: number;
  maxListeners: number;
  /** ISO time the host started this session, or null. */
  startedAt: string | null;
  /** The signed-in viewer: may they join, and as what. Null when signed out. */
  you: { gate: VoiceGate; role: VoiceRole } | null;
}

// ── Realtime ("token:<mint>") ───────────────────────────────────────────────────────────

/** The host started the room (once per session). */
export interface VoiceLiveEvent {
  type: "voice-live";
  mint: string;
  room: string;
  host: ProfileCard;
  /** Session id (a new one each time the room opens). */
  session: string;
  at: string;
}
/** The room closed (everyone left, the host or a moderator closed it). */
export interface VoiceEndedEvent {
  type: "voice-ended";
  mint: string;
  room: string;
  session: string;
  at: string;
}
export type VoiceRealtimeEvent = VoiceLiveEvent | VoiceEndedEvent;

// ── Signal ("user#<wallet>" + push) ─────────────────────────────────────────────────────

/**
 * A token's creator went live in its voice room. Sent to the token's community (chat
 * participants, followers of the creator, holders who watch the token), at most once per token
 * per VOICE_NOTIFY_COOLDOWN_HOURS, never to a wallet that blocked the host or that the host
 * blocked.
 */
export interface VoiceLiveSignal {
  id: string;
  createdAt: string;
  read: boolean;
  kind: "voice-live";
  mint: string;
  symbol: string | null;
  name: string | null;
  host: ProfileCard;
  /** Opens the token page with the voice room. */
  link: SignalLink;
}

/** A token's community is notified about its voice room at most once per this many hours. */
export const VOICE_NOTIFY_COOLDOWN_HOURS = 6;
