// Write read operations retry settings - 500ms * 20 = 10 seconds - time should be higher than block time (5s)
export const WRITE_READ_OPERATIONS_RETRY_COUNT = 20;
export const WRITE_READ_OPERATIONS_RETRY_DELAY = 500; // 500ms

// Receipt fetcher retry settings
export const RECEIPT_FETCH_RETRIES = 100;

export const DB_QUERY_TIMEOUT = 10000; // 10 seconds
export const BLOCKCHAIN_FALLBACK_EVERY_NTH_ATTEMPT = 5;

// Default gas estimation multiplier (10% buffer for safety)
export const DEFAULT_GAS_ESTIMATION_MULTIPLIER = 1.1;
