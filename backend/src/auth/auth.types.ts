import type { Request } from 'express';

export type AuthUser = {
  id: string;
  email: string;
};

/** Request after AuthGuard has accepted the sign-in cookie. */
export type AuthedRequest = Request & {
  authUser?: AuthUser;
  authToken?: string;
};
