import CryptoJS from 'crypto-js';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

// Secrets at rest (API keys, service account JSON, tokens, TOTP secrets...).
// v2 (current): AES-256-GCM, authenticated (a changed ciphertext fails to
// decrypt), key derived from ENCRYPT_KEY with scrypt. Stored as
// "v2:" + base64url(iv | tag | ciphertext).
// v1 (legacy, read only): CryptoJS AES passphrase format, base64 again.
// Keep in sync with demc-express/utils/encryption.ts.

const SECRET_KEY = process.env.ENCRYPT_KEY!;
const V2 = 'v2:';
let v2Key: Buffer | null = null;
const keyV2 = (): Buffer => {
  if (!SECRET_KEY) throw new Error('ENCRYPT_KEY is not set.');
  v2Key ??= scryptSync(SECRET_KEY, 'agenticsoc-encryption-v2', 32);
  return v2Key;
};

export const encrypt = (token: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyV2(), iv);
  const body = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  return V2 + Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
};

export const decrypt = (encrypted: string): string => {
  if (encrypted.startsWith(V2)) {
    const raw = Buffer.from(encrypted.slice(V2.length), 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', keyV2(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }
  const decrypted: string = Buffer.from(encrypted, 'base64').toString('utf8');
  const bytes = CryptoJS.AES.decrypt(decrypted, SECRET_KEY);
  return bytes.toString(CryptoJS.enc.Utf8);
};

// True when the value is stored in the legacy (v1) format.
export const isLegacyCipher = (value: string | null | undefined): boolean => !!value && !value.startsWith(V2);
