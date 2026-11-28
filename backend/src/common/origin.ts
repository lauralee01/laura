import { ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';

function normalizeOrigin(value: string): string {
  return value.trim().replace(/\/+$/, '');
}

/**
 * Origins allowed to call state-changing auth routes: the CORS list plus FRONTEND_URL.
 * Requests with no Origin header (curl, server-to-server) are not browser requests and skip this check.
 */
export function getTrustedOrigins(): string[] {
  const raw = process.env.CORS_ORIGIN?.trim();
  const fromCors =
    raw === undefined || raw === ''
      ? ['http://localhost:3000', 'http://127.0.0.1:3000']
      : raw.split(',');
  const frontend = process.env.FRONTEND_URL?.trim();
  const all = frontend ? [...fromCors, frontend] : fromCors;
  return all.map(normalizeOrigin).filter(Boolean);
}

export function assertTrustedOrigin(req: Request): void {
  const origin = req.headers.origin;
  if (!origin) {
    return;
  }
  if (!getTrustedOrigins().includes(normalizeOrigin(origin))) {
    throw new ForbiddenException('Request origin is not allowed.');
  }
}
