import { describe, it, expect } from "@jest/globals";

import { Crypto, decryptPrivateKey } from "@/utils/crypto";

describe("[unit] utils/crypto", () => {
  // 0x + 64 hex — the form the config layer validates and passes in.
  const KEY = "0x" + "ab".repeat(32);
  const SECRET = "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";

  it("round-trips encrypt -> decrypt with a 0x-prefixed key", () => {
    const crypto = new Crypto(KEY);
    const { ciphertext, iv } = crypto.encryptText(SECRET);

    expect(ciphertext).not.toEqual(SECRET);
    expect(crypto.decryptText(ciphertext, iv)).toEqual(SECRET);
  });

  it("decryptPrivateKey recovers what createCredentials encrypted", () => {
    const { ciphertext, iv } = new Crypto(KEY).encryptText(SECRET);

    expect(decryptPrivateKey({ cryptoKey: KEY, ciphertext, iv })).toEqual(SECRET);
  });

  it("produces a fresh iv per encryption", () => {
    const crypto = new Crypto(KEY);

    expect(crypto.encryptText(SECRET).iv).not.toEqual(crypto.encryptText(SECRET).iv);
  });
});
