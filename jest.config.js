/** @type {import('ts-jest').JestConfigWithTsJest} */
export default {
  preset: "ts-jest",
  testEnvironment: "node",
  roots: [ "test" ],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  // Coverage is scoped to code that carries logic. Excluded:
  // - contracts/**   : ABI passthrough adapters — no logic; correctness is defined in the contract
  // - abi/**         : generated ABIs + the generic AbiWrapper
  // - chain/client.ts: viem wrapper
  collectCoverageFrom: [
    "src/**/*.ts",
    "!src/**/index.ts",
    "!src/abi/**",
    "!src/contracts/**",
    "!src/chain/client.ts",
    "!src/logger.ts",
  ],
}
