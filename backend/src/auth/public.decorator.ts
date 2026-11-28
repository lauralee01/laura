import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'auth:isPublic';

/**
 * Lets a route or controller be reached without signing in.
 * Everything else requires a live sign-in cookie (AuthGuard runs on every request).
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
