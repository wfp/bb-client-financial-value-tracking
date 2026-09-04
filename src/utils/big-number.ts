import BigNumberLib from 'bignumber.js';

BigNumberLib.config({ ROUNDING_MODE: BigNumberLib.ROUND_HALF_CEIL });

// Re-export the base class (value + type + namespace) rather than subclassing.
// A subclass loses the base's method/constructor surface when the .d.ts is
// bundled for standalone consumers; the config side effect above still applies.
export { BigNumberLib as BigNumber };

