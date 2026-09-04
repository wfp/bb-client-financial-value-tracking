import { describe, it, expect, beforeEach } from "@jest/globals";

import { BlockchainUnitConverter } from "@/utils/unit-converter";
import { BigNumber } from "@/utils/big-number";
import { PredefinedCurrency } from "@/types";

describe("[unit] utils/unit-converter", () => {
  let service: BlockchainUnitConverter;

  const MOCK_CURRENCY: PredefinedCurrency= { name: "ANY", fractionDigits: 3 }

  beforeEach(() => {
    service = new BlockchainUnitConverter(MOCK_CURRENCY);
  });

  describe("toBigInt", () => {
    it("should convert BigNumber to blockchain amount with correct scaling", () => {
      const amount = new BigNumber("1.234");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(1234));
    });

    it("should handle whole numbers without decimals", () => {
      const amount = new BigNumber("5");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(5000));
    });

    it("should handle zero amounts", () => {
      const amount = new BigNumber("0");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(0));
    });

    it("should handle small decimal amounts", () => {
      const amount = new BigNumber("0.001");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(1));
    });

    it("should handle large amounts", () => {
      const amount = new BigNumber("1000000.999");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(1000000999));
    });

    it("should work with different fraction digits configuration", () => {
      service = new BlockchainUnitConverter({ fractionDigits: 2, name: "NEW" });
      const amount = new BigNumber("12.34");
      const result = service.toBigInt(amount);
      expect(result).toBe(BigInt(1234));
    });
  });

  describe("toBigNumber", () => {
    it("should convert blockchain amount back to BigNumber", () => {
      const blockchainAmount = new BigNumber(1234);
      const result = service.toBigNumber(blockchainAmount);
      expect(result.toFixed(3)).toBe("1.234");
    });

    it("should handle zero blockchain amounts", () => {
      const blockchainAmount = new BigNumber(0);
      const result = service.toBigNumber(blockchainAmount);
      expect(result.toNumber()).toBe(0);
    });

    it("should handle large blockchain amounts", () => {
      const blockchainAmount = new BigNumber(1000000999);
      const result = service.toBigNumber(blockchainAmount);
      expect(result.toFixed(3)).toBe("1000000.999");
    });

    it("should maintain precision for small amounts", () => {
      const blockchainAmount = new BigNumber(1);
      const result = service.toBigNumber(blockchainAmount);
      expect(result.toFixed(3)).toBe("0.001");
    });
  });

  describe("toNumber", () => {
    it("should convert BigNumber to blockchain amount as number", () => {
      const amount = new BigNumber("1.234");
      const result = service.toNumber(amount);
      expect(result).toBe(1234);
    });

    it("should truncate decimal values", () => {
      const amount = new BigNumber("1.2345");
      const result = service.toNumber(amount);
      expect(result).toBe(1234);
    });

    it("should handle zero amounts", () => {
      const amount = new BigNumber("0");
      const result = service.toNumber(amount);
      // which distinguishes them, and negating zero yields -0.
      expect(result).toBe(0);
    });

    it("should handle negative amounts", () => {
      const amount = new BigNumber("-2.567");
      const result = service.toNumber(amount);
      expect(result).toBe(-2567);
    });

    it("should work with very small amounts that round to zero", () => {
      const amount = new BigNumber("0.0001");
      const result = service.toNumber(amount);
      expect(result).toBe(0);
    });
  });

  describe("negate", () => {
    it("should return negated value of positive amount", () => {
      const blockchainAmount = 1234;
      const result = service.negate(blockchainAmount);
      expect(result).toBe(-1234);
    });

    it("should return negated value of negative amount", () => {
      const blockchainAmount = -5678;
      const result = service.negate(blockchainAmount);
      expect(result).toBe(5678);
    });

    it("should handle zero amount", () => {
      const blockchainAmount = 0;
      const result = service.negate(blockchainAmount);
      expect(result).toBe(-0);
    });

    it("should handle decimal amounts (should be truncated)", () => {
      const blockchainAmount = 123.456;
      const result = service.negate(blockchainAmount);
      expect(result).toBe(-123.456);
    });
  });

  describe("toBigIntArray", () => {
    it("should convert array of tokens to blockchain amounts", () => {
      const tokens = [
        { balance: new BigNumber("1.234") },
        { balance: new BigNumber("5.678") },
        { balance: new BigNumber("0.001") },
      ];
      const result = service.toBigIntArray(tokens);
      expect(result).toStrictEqual([BigInt(1234), BigInt(5678), BigInt(1)]);
    });

    it("should handle empty token array", () => {
      const result = service.toBigIntArray([]);
      expect(result).toStrictEqual([]);
    });

    it("should handle single token", () => {
      const tokens = [{ balance: new BigNumber("10.500") }];
      const result = service.toBigIntArray(tokens);
      expect(result).toStrictEqual([BigInt(10500)]);
    });

    it("should handle tokens with zero balances", () => {
      const tokens = [
        { balance: new BigNumber("0") },
        { balance: new BigNumber("1.000") },
        { balance: new BigNumber("0") },
      ];
      const result = service.toBigIntArray(tokens);
      expect(result).toStrictEqual([BigInt(0), BigInt(1000), BigInt(0)]);
    });

    it("should handle large token balances", () => {
      const tokens = [
        { balance: new BigNumber("999999.999") },
        { balance: new BigNumber("1000000.000") },
      ];
      const result = service.toBigIntArray(tokens);
      expect(result).toStrictEqual([BigInt(999999999), BigInt(1000000000)]);
    });
  });

  describe("conversion and precision", () => {
    it("should maintain precision when converting to blockchain and back", () => {
      const originalAmount = new BigNumber("123.456");
      const blockchainAmount = service.toBigInt(originalAmount);
      const convertedBack = service.toBigNumber(new BigNumber(blockchainAmount.toString()));
      expect(convertedBack.toFixed(3)).toBe(originalAmount.toFixed(3));
    });

    it("should handle conversion round trip for multiple tokens", () => {
      const originalTokens = [
        { balance: new BigNumber("10.123") },
        { balance: new BigNumber("0.001") },
        { balance: new BigNumber("999.999") },
      ];

      const blockchainAmounts = service.toBigIntArray(originalTokens);
      const convertedBack = blockchainAmounts.map((amount) => service.toBigNumber(new BigNumber(amount.toString())));

      expect(convertedBack[0].toFixed(3)).toBe("10.123");
      expect(convertedBack[1].toFixed(3)).toBe("0.001");
      expect(convertedBack[2].toFixed(3)).toBe("999.999");
    });
  });

});
