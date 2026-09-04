import { describe, it, expect, beforeEach, jest } from '@jest/globals';

import { ErrorClassifierService, ParityErrorCodes } from '@/chain/error-classifier';
import { BlockchainConfigService } from '@/chain/config';

describe('[unit] /infra/error-classifier.service', () => {
  let errorClassifierService: ErrorClassifierService;
  let mockedConfigService: jest.Mocked<BlockchainConfigService>;

  beforeEach(async () => {
    jest.clearAllMocks();

    mockedConfigService = {
      getClientType: jest.fn(),
      retryOnSpecificErrors: jest.fn(),
    } as unknown as jest.Mocked<BlockchainConfigService>;

    errorClassifierService = new ErrorClassifierService(mockedConfigService);

  });

  describe('Feature flag: retryOnSpecificErrors disabled (default - retry on all write errors)', () => {
    beforeEach(() => {
      jest.spyOn(mockedConfigService, 'retryOnSpecificErrors').mockReturnValue(false);
    });

    it('should return isRetriable=true for all write errors when retryOnSpecificErrors is disabled', () => {
      const vmError = { code: ParityErrorCodes.VM_EXECUTION_ERROR };
      const result = errorClassifierService.isRetriableWriteError(vmError);
      expect(result.isRetriable).toBe(true);
      expect(result.shouldIncrementNonce).toBe(true);
    });

    it('should return isRetriable=true for execution exception when retryOnSpecificErrors is disabled', () => {
      const error = { code: ParityErrorCodes.EXECUTION_EXCEPTION };
      const result = errorClassifierService.isRetriableWriteError(error);
      expect(result.isRetriable).toBe(true);
      expect(result.shouldIncrementNonce).toBe(true);
    });

    it('should return isRetriable=true for invalid params when retryOnSpecificErrors is disabled', () => {
      const error = { code: ParityErrorCodes.INVALID_PARAMS };
      const result = errorClassifierService.isRetriableWriteError(error);
      expect(result.isRetriable).toBe(true);
      expect(result.shouldIncrementNonce).toBe(true);
    });

    it('should return isRetriable=true for unknown errors when retryOnSpecificErrors is disabled', () => {
      const error = { code: -99999, message: 'Unknown error' };
      const result = errorClassifierService.isRetriableWriteError(error);
      expect(result.isRetriable).toBe(true);
      expect(result.shouldIncrementNonce).toBe(true);
    });

    it('should return isRetriable=true for empty errors when retryOnSpecificErrors is disabled', () => {
      const result = errorClassifierService.isRetriableWriteError({});
      expect(result.isRetriable).toBe(true);
      expect(result.shouldIncrementNonce).toBe(true);
    });
  });

  describe('Feature flag: retryOnSpecificErrors enabled (smart retry)', () => {
    beforeEach(() => {
      jest.spyOn(mockedConfigService, 'retryOnSpecificErrors').mockReturnValue(true);
    });

    describe('Static error classification tests (Parity)', () => {
      describe('Non-retriable error codes', () => {
        const nonRetriableCodes = [
          { code: ParityErrorCodes.VM_EXECUTION_ERROR, name: 'VM_EXECUTION_ERROR' },
          { code: ParityErrorCodes.TRANSACTION_EXECUTION_ERROR, name: 'TRANSACTION_EXECUTION_ERROR' },
          { code: ParityErrorCodes.EXECUTION_EXCEPTION, name: 'EXECUTION_EXCEPTION' },
          { code: ParityErrorCodes.INVALID_PARAMS, name: 'INVALID_PARAMS' },
          { code: ParityErrorCodes.METHOD_NOT_FOUND, name: 'METHOD_NOT_FOUND' },
          { code: ParityErrorCodes.NOT_IMPLEMENTED, name: 'NOT_IMPLEMENTED' },
          { code: ParityErrorCodes.METHOD_DEPRECATED, name: 'METHOD_DEPRECATED' },
          { code: ParityErrorCodes.ACCOUNT_LOCKED, name: 'ACCOUNT_LOCKED' },
          { code: ParityErrorCodes.INVALID_PASSWORD, name: 'INVALID_PASSWORD' },
          { code: ParityErrorCodes.ACCOUNT_ERROR, name: 'ACCOUNT_ERROR' },
          { code: ParityErrorCodes.REQUEST_REJECTED, name: 'REQUEST_REJECTED' },
          { code: ParityErrorCodes.QUEUE_LIMIT, name: 'QUEUE_LIMIT' },
        ];

        nonRetriableCodes.forEach(({ code, name }) => {
          it(`should classify ${name} (${code}) as non-retriable for writes`, () => {
            const error = { code, message: `Error: ${name}` };
            const result = errorClassifierService.isRetriableWriteError(error);
            expect(result.isRetriable).toBe(false);
            expect(result.shouldIncrementNonce).toBe(false);
          });

          it(`should classify ${name} (${code}) as non-retriable for reads`, () => {
            const error = { code, message: `Error: ${name}` };
            expect(errorClassifierService.isRetriableReadError(error)).toBe(false);
          });
        });
      });

      describe('Retriable error codes', () => {
        const retriableCodes = [
          { code: ParityErrorCodes.STILL_SYNCING, name: 'STILL_SYNCING' },
          { code: ParityErrorCodes.NO_PEERS, name: 'NO_PEERS' },
          { code: ParityErrorCodes.NO_LIGHT_PEERS, name: 'NO_LIGHT_PEERS' },
          { code: ParityErrorCodes.INTERNAL_ERROR, name: 'INTERNAL_ERROR' },
          { code: ParityErrorCodes.DATABASE_ERROR, name: 'DATABASE_ERROR' },
          { code: ParityErrorCodes.FETCH_ERROR, name: 'FETCH_ERROR' },
        ];

        retriableCodes.forEach(({ code, name }) => {
          it(`should classify ${name} (${code}) as retriable for writes`, () => {
            const error = { code, message: `Error: ${name}` };
            const result = errorClassifierService.isRetriableWriteError(error);
            expect(result.isRetriable).toBe(true);
            expect(result.shouldIncrementNonce).toBe(false);
          });

          it(`should classify ${name} (${code}) as retriable for reads`, () => {
            const error = { code, message: `Error: ${name}` };
            expect(errorClassifierService.isRetriableReadError(error)).toBe(true);
          });
        });
      });

      describe('UNKNOWN_SEND_ERROR special handling', () => {
        it('should classify UNKNOWN_SEND_ERROR as non-retriable for writes', () => {
          const error = { code: ParityErrorCodes.UNKNOWN_SEND_ERROR, message: 'Unknown send error' };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(false);
          expect(result.shouldIncrementNonce).toBe(false);
        });

        it('should classify UNKNOWN_SEND_ERROR as retriable for reads', () => {
          const error = { code: ParityErrorCodes.UNKNOWN_SEND_ERROR, message: 'Unknown send error' };
          expect(errorClassifierService.isRetriableReadError(error)).toBe(true);
        });
      });

      describe('Unknown error codes - default behavior', () => {
        it('should classify unknown code as retriable for reads (safe default)', () => {
          const error = { code: -99999, message: 'Unknown error' };
          expect(errorClassifierService.isRetriableReadError(error)).toBe(true);
        });

        it('should classify unknown code as non-retriable for writes (safe default)', () => {
          const error = { code: -99999, message: 'Unknown error' };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(false);
          expect(result.shouldIncrementNonce).toBe(false);
        });
      });
    });

    describe('Network error patterns', () => {
      const networkErrorPatterns = [
        { pattern: 'timeout', message: 'Request timeout after 30000ms' },
        { pattern: 'etimedout', message: 'ETIMEDOUT: Connection timed out' },
        { pattern: 'econnrefused', message: 'ECONNREFUSED: Connection refused' },
        { pattern: 'econnreset', message: 'ECONNRESET: Connection reset by peer' },
        { pattern: 'enotfound', message: 'ENOTFOUND: getaddrinfo ENOTFOUND localhost' },
        { pattern: 'enetunreach', message: 'ENETUNREACH: Network is unreachable' },
        { pattern: 'socket hang up', message: 'Socket hang up' },
        { pattern: 'network error', message: 'Network error occurred' },
        { pattern: 'fetch failed', message: 'Fetch failed: Unable to connect' },
      ];

      networkErrorPatterns.forEach(({ pattern, message }) => {
        it(`should classify "${pattern}" as retriable for writes`, () => {
          const error = { message };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(true);
          expect(result.shouldIncrementNonce).toBe(false);
        });

        it(`should classify "${pattern}" as retriable for reads`, () => {
          const error = { message };
          expect(errorClassifierService.isRetriableReadError(error)).toBe(true);
        });
      });
    });

    describe('Special message handling', () => {
      it('should classify "already imported" message as retriable for writes', () => {
        const error = { message: 'Transaction already imported' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(true);
      });

      it('should classify "already known" message as retriable for writes', () => {
        const error = { message: 'Transaction already known' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(true);
      });

      it('should handle case-insensitive message matching for "already imported"', () => {
        const error = { message: 'TRANSACTION ALREADY IMPORTED' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(true);
      });

      it('should handle partial message matching for "already imported"', () => {
        const error = { message: 'Error: transaction was already imported into the pool' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(true);
      });
    });

    describe('Nonce increment behavior (NEW FEATURE)', () => {
      describe('Network errors should NOT increment nonce', () => {
        const networkErrors = [
          { message: 'fetch failed', name: 'fetch failed' },
          { message: 'Connection timeout', name: 'timeout' },
          { message: 'ECONNREFUSED', name: 'connection refused' },
          { message: 'ECONNRESET', name: 'connection reset' },
          { message: 'Socket hang up', name: 'socket hang up' },
        ];

        networkErrors.forEach(({ message, name }) => {
          it(`should return shouldIncrementNonce=false for ${name}`, () => {
            const error = { message };
            const result = errorClassifierService.isRetriableWriteError(error);
            expect(result.isRetriable).toBe(true);
            expect(result.shouldIncrementNonce).toBe(false);
          });
        });
      });

      describe('Already imported errors SHOULD increment nonce', () => {
        it('should return shouldIncrementNonce=true for "already imported"', () => {
          const error = { message: 'Transaction already imported' };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(true);
          expect(result.shouldIncrementNonce).toBe(true);
        });

        it('should return shouldIncrementNonce=true for "already known"', () => {
          const error = { message: 'Transaction already known' };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(true);
          expect(result.shouldIncrementNonce).toBe(true);
        });
      });

      describe('Blockchain error codes should NOT increment nonce', () => {
        const retriableBlockchainCodes = [
          { code: ParityErrorCodes.INTERNAL_ERROR, name: 'INTERNAL_ERROR' },
          { code: ParityErrorCodes.DATABASE_ERROR, name: 'DATABASE_ERROR' },
          { code: ParityErrorCodes.STILL_SYNCING, name: 'STILL_SYNCING' },
        ];

        retriableBlockchainCodes.forEach(({ code, name }) => {
          it(`should return shouldIncrementNonce=false for ${name}`, () => {
            const error = { code };
            const result = errorClassifierService.isRetriableWriteError(error);
            expect(result.isRetriable).toBe(true);
            expect(result.shouldIncrementNonce).toBe(false);
          });
        });
      });

      describe('Non-retriable errors should NOT increment nonce', () => {
        it('should return shouldIncrementNonce=false for VM_EXECUTION_ERROR', () => {
          const error = { code: ParityErrorCodes.VM_EXECUTION_ERROR };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(false);
          expect(result.shouldIncrementNonce).toBe(false);
        });

        it('should return shouldIncrementNonce=false for unknown errors', () => {
          const error = { code: -99999 };
          const result = errorClassifierService.isRetriableWriteError(error);
          expect(result.isRetriable).toBe(false);
          expect(result.shouldIncrementNonce).toBe(false);
        });
      });
    });

    describe('Nested error structure extraction', () => {
      it('should extract error code from error.code', () => {
        const error = { code: ParityErrorCodes.VM_EXECUTION_ERROR };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should extract error code from error.cause.code', () => {
        const error = { message: 'Wrapper', cause: { code: ParityErrorCodes.VM_EXECUTION_ERROR } };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should extract error code from error.cause.cause.code', () => {
        const error = {
          message: 'Outer',
          cause: { message: 'Middle', cause: { code: ParityErrorCodes.VM_EXECUTION_ERROR } },
        };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should extract error code from deeply nested cause (viem pattern)', () => {
        const error = {
          message: 'Transaction failed',
          cause: {
            message: 'RPC error',
            cause: {
              message: 'HTTP error',
              cause: { code: ParityErrorCodes.VM_EXECUTION_ERROR },
            },
          },
        };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should extract message from error.shortMessage', () => {
        const error = { shortMessage: 'Connection timeout' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should extract message from error.details', () => {
        const error = { details: 'Connection timeout' };
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(true);
        expect(result.shouldIncrementNonce).toBe(false);
      });
    });

    describe('Edge cases', () => {
      it('should handle null error for reads (returns true - safe default)', () => {
        expect(errorClassifierService.isRetriableReadError(null)).toBe(true);
      });

      it('should handle undefined error for reads (returns true - safe default)', () => {
        expect(errorClassifierService.isRetriableReadError(undefined)).toBe(true);
      });

      it('should handle null error for writes (returns false - safe default)', () => {
        const result = errorClassifierService.isRetriableWriteError(null);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should handle undefined error for writes (returns false - safe default)', () => {
        const result = errorClassifierService.isRetriableWriteError(undefined);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should handle empty object error for reads (returns true)', () => {
        expect(errorClassifierService.isRetriableReadError({})).toBe(true);
      });

      it('should handle empty object error for writes (returns false)', () => {
        const result = errorClassifierService.isRetriableWriteError({});
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });

      it('should ignore non-numeric code values', () => {
        const error = { code: 'INTERNAL_ERROR', message: 'Some error' };
        expect(errorClassifierService.isRetriableReadError(error)).toBe(true);
        const result = errorClassifierService.isRetriableWriteError(error);
        expect(result.isRetriable).toBe(false);
        expect(result.shouldIncrementNonce).toBe(false);
      });
    });
  });
});
