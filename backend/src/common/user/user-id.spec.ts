import { UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthedRequest } from '../../auth/auth.types';
import { getUserId } from './user-id';

describe('getUserId', () => {
  it('returns the signed-in user id', () => {
    const req = {
      authUser: { id: 'user-123', email: 'a@b.co' },
    } as AuthedRequest as Request;

    expect(getUserId(req)).toBe('user-123');
  });

  it('refuses a request that has no signed-in user', () => {
    const req = {} as Request;

    expect(() => getUserId(req)).toThrow(UnauthorizedException);
  });
});
