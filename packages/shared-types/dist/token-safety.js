// ── Token safety (main API) ─────────────────────────────────────────────────────────────
/**
 * The launch window: buys whose block time is at most this many seconds after the token's
 * creation count as "bought at launch". 30 s is the anti-sniper fee's decay window; one
 * constant for every token.
 */
export const LAUNCH_WINDOW_SECONDS = 30;
/** Wallets listed in the safety panel's top-holders row. */
export const SAFETY_TOP_HOLDERS = 10;
// ── Price alerts (DEEP Social) ──────────────────────────────────────────────────────────
/** Active alerts one wallet may hold at once. */
export const PRICE_ALERTS_MAX = 20;
/** Most fraction digits a target may have. */
export const PRICE_ALERT_MAX_DECIMALS = 18;
/** Most digits in total (integer + fraction) a target may have. */
export const PRICE_ALERT_MAX_DIGITS = 30;
/**
 * A decimal string as an exact rational `int / 10^scale`: "0.000012" → {int: 12n, scale: 6}.
 * Null for anything that is not a plain positive decimal within the limits (no signs,
 * exponents, spaces or separators).
 */
export function parseDecimal(s) {
    if (typeof s !== "string")
        return null;
    const m = /^(\d+)(?:\.(\d+))?$/.exec(s.trim());
    if (!m)
        return null;
    const whole = m[1].replace(/^0+(?=\d)/, "");
    const frac = (m[2] ?? "").replace(/0+$/, "");
    if (frac.length > PRICE_ALERT_MAX_DECIMALS)
        return null;
    if (whole.replace(/^0+/, "").length + frac.length > PRICE_ALERT_MAX_DIGITS)
        return null;
    const int = BigInt(whole + frac);
    if (int <= 0n)
        return null;
    return { int, scale: frac.length };
}
/** The canonical string of a parsed decimal ("000.50" → "0.5"). */
export function decimalString(d) {
    if (d.scale === 0)
        return d.int.toString();
    const s = d.int.toString().padStart(d.scale + 1, "0");
    const out = `${s.slice(0, -d.scale)}.${s.slice(-d.scale)}`.replace(/\.?0+$/, "");
    return out;
}
/**
 * A token's spot reserves: its DeepSwap pool's latest reserves once graduated (when indexed),
 * else the curve's virtual reserves; the same source as the token page's price. Null when
 * there is no positive price.
 */
export function spotReservesOf(t) {
    try {
        if (t.lifecycle === "graduated" && t.poolSolLiquidity && t.poolTokenReserves) {
            const quote = BigInt(t.poolSolLiquidity);
            const token = BigInt(t.poolTokenReserves);
            return quote > 0n && token > 0n ? { quote, token } : null;
        }
        const quote = BigInt(t.virtualSolReserves);
        const token = BigInt(t.virtualTokenReserves);
        return quote > 0n && token > 0n ? { quote, token } : null;
    }
    catch {
        return null;
    }
}
/**
 * Compares the spot price of one whole token (in whole quote units) with a decimal target,
 * exactly: price = quote × 10^tokenDecimals / (token × 10^quoteDecimals). Returns -1, 0 or 1
 * (price below, at, above the target).
 */
export function comparePrice(r, tokenDecimals, quoteDecimals, target) {
    const lhs = r.quote * 10n ** BigInt(tokenDecimals) * 10n ** BigInt(target.scale);
    const rhs = target.int * r.token * 10n ** BigInt(quoteDecimals);
    return lhs === rhs ? 0 : lhs > rhs ? 1 : -1;
}
/** Whether an alert fires at this comparison (the boundary itself fires). */
export const priceAlertFires = (direction, cmp) => direction === "above" ? cmp >= 0 : cmp <= 0;
/**
 * The spot price of one whole token in whole quote units as a decimal string, floored, with at
 * most `significant` significant digits (default 6): "0.0000000281", "1.234". "0" when the
 * price is below 10^-PRICE_ALERT_MAX_DECIMALS.
 */
export function spotPriceString(r, tokenDecimals, quoteDecimals, significant = 6) {
    const scale = PRICE_ALERT_MAX_DECIMALS;
    const num = r.quote * 10n ** BigInt(tokenDecimals) * 10n ** BigInt(scale);
    const den = r.token * 10n ** BigInt(quoteDecimals);
    let int = num / den;
    if (int === 0n)
        return "0";
    const digits = int.toString().length;
    if (digits > significant) {
        const cut = 10n ** BigInt(digits - significant);
        int = (int / cut) * cut;
    }
    return decimalString({ int, scale });
}
//# sourceMappingURL=token-safety.js.map