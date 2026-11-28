import type { Request } from 'express';
import type { RequestWithLauraSession } from '../session/session.util';

/**
 * Id of the user who owns this request's data. Every route reads its owner from here.
 *
 * TEMPORARY: until step 7 of docs/AUTH_MIGRATION_PLAN.md this is still the anonymous
 * cookie id. Step 7 switches it to the signed-in user (`req.authUser.id`).
 */
export function getUserId(req: Request): string {
  const id = (req as RequestWithLauraSession).lauraSessionId?.trim();
  if (!id) {
    throw new Error('Missing user id on request');
  }
  return id;
}
