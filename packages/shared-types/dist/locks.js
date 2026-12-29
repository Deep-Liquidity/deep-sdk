/**
 * Token and LP locks (deep-locker; docs/LOCKER.md), read by DEEP's indexer from the lock accounts
 * and the transactions of the program.
 *
 *   GET {DEEP_API}/v1/locks                    LockPage     open locks, filtered, sorted, paged
 *   GET {DEEP_API}/v1/locks/:address/history   LockHistory  what happened to one lock
 *   GET {DEEP_API}/v1/locks/:address           LockOne      one lock, open or closed
 *   GET {DEEP_API}/v1/locks/standing           LockStandings  what the locks of each mint hold back
 *
 * `open` is false until the locker program is on the cluster and its accounts have been read once:
 * the lists are then empty because there is nothing to list yet, not because nobody locked.
 * Amounts are base units as decimal strings, times are unix seconds of the cluster's clock.
 */
export const LOCK_SORTS = ["end", "created"];
export const MAX_LOCK_PAGE = 500;
/** GET /v1/locks/standing takes at most this many mints in `mints`. */
export const MAX_STANDING_MINTS = 200;
//# sourceMappingURL=locks.js.map