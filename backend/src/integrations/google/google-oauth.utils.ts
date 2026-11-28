import { createHash } from 'crypto';

export function userFingerprint(userId: string): string {
  return createHash('sha256').update(userId).digest('hex').slice(0, 12);
}

export function tryHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return '(invalid URL)';
  }
}
