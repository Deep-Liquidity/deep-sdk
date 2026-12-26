/** Token amounts as text, with integer arithmetic only: no JS float ever holds an amount. */
/**
 * Base units -> "1,234.5". Truncates (never rounds up) to `maxFraction` decimals and drops
 * trailing zeros. A non-zero amount never reads as 0: one too small for `maxFraction` decimals
 * keeps its first two significant digits instead ("0.0025", "0.000000001").
 */
export function formatUnits(amount, decimals, maxFraction = 2) {
    const neg = amount < 0n;
    const abs = neg ? -amount : amount;
    const base = 10n ** BigInt(decimals);
    const whole = abs / base;
    const digits = (abs % base).toString().padStart(decimals, "0");
    let places = Math.max(0, Math.min(maxFraction, decimals));
    const first = digits.search(/[1-9]/);
    if (whole === 0n && first >= places)
        places = first + 2;
    const frac = digits.slice(0, places).replace(/0+$/, "");
    const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${neg ? "-" : ""}${grouped}${frac ? `.${frac}` : ""}`;
}
//# sourceMappingURL=amount.js.map