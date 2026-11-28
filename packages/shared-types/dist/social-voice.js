/** LiveKit room name of a token's voice room. */
export const voiceRoomName = (mint) => `voice:${mint}`;
/** Defaults of the server settings VOICE_MAX_LISTENERS / VOICE_MAX_SPEAKERS. */
export const VOICE_DEFAULT_MAX_LISTENERS = 200;
export const VOICE_DEFAULT_MAX_SPEAKERS = 10;
/** A token's community is notified about its voice room at most once per this many hours. */
export const VOICE_NOTIFY_COOLDOWN_HOURS = 6;
//# sourceMappingURL=social-voice.js.map