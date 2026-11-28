import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthedRequest } from '../../auth/auth.types';

/**
 * Id of the signed-in user who owns this request's data. Every route reads its owner from here.
 * The global AuthGuard sets `authUser` before any route runs; a request without it is refused.
 */
export function getUserId(req: Request): string {
  const id = (req as AuthedRequest).authUser?.id?.trim();
  if (!id) {
    throw new UnauthorizedException();
  }
  return id;
}
