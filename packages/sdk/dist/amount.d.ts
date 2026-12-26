/** Token amounts as text, with integer arithmetic only: no JS float ever holds an amount. */
/**
 * Base units -> "1,234.5". Truncates (never rounds up) to `maxFraction` decimals and drops
 * trailing zeros. A non-zero amount never reads as 0: one too small for `maxFraction` decimals
 * keeps its first two significant digits instead ("0.0025", "0.000000001").
 */
export declare function formatUnits(amount: bigint, decimals: number, maxFraction?: number): string;
