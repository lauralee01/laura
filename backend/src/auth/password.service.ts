import { Injectable } from '@nestjs/common';
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from 'crypto';

function scryptAsync(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (err, key) => {
      if (err) {
        reject(err);
      } else {
        resolve(key);
      }
    });
  });
}

/** Work factors. Stored with each hash so they can be raised later without breaking old hashes. */
const DEFAULT_PARAMS = { N: 16384, r: 8, p: 1 } as const;
const KEY_LENGTH = 64;
const SALT_BYTES = 16;
const HASH_PREFIX = 'scrypt';

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Hashes and checks passwords with scrypt (Node built-in, no extra dependency).
 * Stored format: `scrypt$N$r$p$saltHex$hashHex`.
 */
@Injectable()
export class PasswordService {
  /** True when the password is within the length rules. Does not trim. */
  isAcceptablePassword(password: string): boolean {
    return (
      typeof password === 'string' &&
      password.length >= MIN_PASSWORD_LENGTH &&
      password.length <= MAX_PASSWORD_LENGTH
    );
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const { N, r, p } = DEFAULT_PARAMS;
    const derived = await scryptAsync(password, salt, KEY_LENGTH, { N, r, p });
    return [
      HASH_PREFIX,
      N,
      r,
      p,
      salt.toString('hex'),
      derived.toString('hex'),
    ].join('$');
  }

  /** Returns false for wrong passwords and for malformed stored values. */
  async verifyPassword(
    password: string,
    stored: string | null,
  ): Promise<boolean> {
    if (!stored) {
      return false;
    }

    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== HASH_PREFIX) {
      return false;
    }

    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    if (
      !Number.isInteger(N) ||
      !Number.isInteger(r) ||
      !Number.isInteger(p) ||
      salt.length === 0 ||
      expected.length === 0
    ) {
      return false;
    }

    const derived = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
    });

    return (
      derived.length === expected.length && timingSafeEqual(derived, expected)
    );
  }
}
