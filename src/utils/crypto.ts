import * as crypto from 'crypto';
import type { Hex } from 'viem';

interface EncryptResponse {
  ciphertext: string;
  iv: string;
}

export class Crypto {
  private readonly keyBytes: Buffer;

  // The rest of the library uses 0x-prefixed hex; Buffer.from(hex) does not
  // understand the prefix, so strip it once here at the raw-bytes boundary.
  constructor(key: string) {
    this.keyBytes = Buffer.from(key.replace(/^0x/, ''), 'hex');
  }

  public encryptText(plainText: string): EncryptResponse {
    const iv = crypto.randomBytes(16).toString('hex');
    const encrypt = crypto.createCipheriv('AES-256-CBC', this.keyBytes, Buffer.from(iv, 'hex'));
    let ciphertext = encrypt.update(plainText, 'utf8', 'hex');
    ciphertext += encrypt.final('hex');
    return { ciphertext, iv };
  }

  public decryptText(ciphertext: string, iv: string): string {
    const decrypt = crypto.createDecipheriv('AES-256-CBC', this.keyBytes, Buffer.from(iv, 'hex'));
    let plainText = decrypt.update(ciphertext, 'hex', 'utf8');
    plainText += decrypt.final();
    return plainText;
  }
}

export interface DecryptPrivateKeyParams {
  cryptoKey: string;
  ciphertext: string;
  iv: string;
}

// Recovers a spendable private key from the encrypted material returned by
// createCredentials. Mirrors the scheme used to encrypt it.
export function decryptPrivateKey({ cryptoKey, ciphertext, iv }: DecryptPrivateKeyParams): Hex {
  return new Crypto(cryptoKey).decryptText(ciphertext, iv) as Hex;
}

export async function generateToken(length: number): Promise<string> {
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    crypto.randomBytes(length, (err, buf) => {
      if (err) reject(err);
      else resolve(buf);
    });
  });
  return buffer.toString('hex');
}

export function generateHash(plainText: string): string {
  return crypto.createHash('sha256').update(plainText).digest('hex');
}
