import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import 'server-only';

// TOTP (RFC 6238): HMAC-SHA1, 6 digits, 30-second steps, as used by Google
// Authenticator, Microsoft Authenticator, 1Password and the like.

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const STEP_SECONDS = 30;
const DIGITS = 6;

export const base32Encode = (buffer: Buffer): string => {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
};

export const base32Decode = (text: string): Buffer => {
  const clean = text.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Invalid base32 secret.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

// 160-bit secret, the size RFC 4226 recommends.
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

export const currentStep = (now = Date.now()): number => Math.floor(now / 1000 / STEP_SECONDS);

export const totpAt = (secret: string, step: number): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** DIGITS;
  return code.toString().padStart(DIGITS, '0');
};

const same = (a: string, b: string): boolean => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// The step the code belongs to (now, or one step either side for clock drift),
// or null. Steps at or before `afterStep` are refused, so a code works once.
export const verifyTotp = (secret: string, code: string, afterStep: number | null, now = Date.now()): number | null => {
  const clean = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(clean)) return null;
  const step = currentStep(now);
  for (const candidate of [step, step - 1, step + 1]) {
    if (afterStep !== null && candidate <= afterStep) continue;
    if (same(totpAt(secret, candidate), clean)) return candidate;
  }
  return null;
};

export const otpauthUri = (secret: string, account: string, issuer = 'AgenticSOC'): string =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;

// ----- Recovery codes -----
const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes (0/o, 1/l/i)
export const RECOVERY_COUNT = 10;

export const normaliseRecoveryCode = (code: string): string => code.toLowerCase().replace(/[^a-z0-9]/g, '');
export const hashRecoveryCode = (code: string): string =>
  createHash('sha256').update(`demc-recovery:${normaliseRecoveryCode(code)}`).digest('hex');

export const newRecoveryCodes = (): string[] =>
  Array.from({ length: RECOVERY_COUNT }, () => {
    const bytes = randomBytes(10);
    const chars = [...bytes].map((b) => RECOVERY_ALPHABET[b % RECOVERY_ALPHABET.length]).join('');
    return `${chars.slice(0, 5)}-${chars.slice(5, 10)}`;
  });
