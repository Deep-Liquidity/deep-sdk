/**
 * Error codes of deep-curve and deep-amm that a client meets around fees and launches, and
 * DEEP's protocol share of the DeepSwap trade fee. The other deep-amm codes are in deep-amm.ts.
 */
/**
 * DEEP's protocol share of the trade fee (per 1e6) under V1: 333_333, one third of the 0.30%
 * trade fee. It is collected into the DEEP fee vault.
 */
export declare const DEEP_AMM_PROTOCOL_FEE_RATE_V1 = 333333n;
/** deep-amm ErrorCode::ProtocolOwnerLocked (6017): a protocol owner other than the fee vault. */
export declare const DEEP_AMM_ERR_PROTOCOL_OWNER_LOCKED = 6017;
/** deep-amm ErrorCode::InvalidProtocolFeeRecipient (6018). */
export declare const DEEP_AMM_ERR_INVALID_PROTOCOL_FEE_RECIPIENT = 6018;
/** deep-curve DeepError::InvalidFee (6009): at launch, a side's protocol fee + reward rate above 10%. */
export declare const DEEP_CURVE_ERR_INVALID_FEE = 6009;
/**
 * deep-curve DeepError::InvalidRewardRate (6039): a reward rate that does not fit the model
 * (Standard takes 0, Creator / Holder 1..=500 bps), or a Config `max_reward_bps` above 500.
 */
export declare const DEEP_CURVE_ERR_INVALID_REWARD_RATE = 6039;
/** deep-curve DeepError::RewardRateAboveMax (6040): a launch above the Config's current `max_reward_bps`. */
export declare const DEEP_CURVE_ERR_REWARD_RATE_ABOVE_MAX = 6040;
/**
 * deep-curve DeepError::LaunchFeeAboveMax (6041): the launch fee, converted at the Pyth price
 * inside `create_token`, is above the creator's `max_launch_fee_lamports`. Nothing was charged;
 * quote again and retry.
 */
export declare const DEEP_CURVE_ERR_LAUNCH_FEE_ABOVE_MAX = 6041;
/**
 * deep-curve DeepError::GraduationImpossible (6042): Config params under which a completed
 * curve would have no SOL or no tokens left for its pool (`validateLaunchParams`).
 */
export declare const DEEP_CURVE_ERR_GRADUATION_IMPOSSIBLE = 6042;
