import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { readAuthCookie } from './auth-cookie';
import type { AuthedRequest } from './auth.types';
import { IS_PUBLIC_KEY } from './public.decorator';

/**
 * Global guard (APP_GUARD). Every route needs a live sign-in cookie unless marked `@Public()`.
 * Attaches `authUser` and `authToken` to the request.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: AuthSessionService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const req = context.switchToHttp().getRequest<AuthedRequest>();

    const token = readAuthCookie(req);
    if (!token) {
      throw new UnauthorizedException();
    }

    const userId = await this.sessions.findUserIdForToken(token);
    if (!userId) {
      throw new UnauthorizedException();
    }

    const user = await this.auth.getUser(userId);
    if (!user) {
      throw new UnauthorizedException();
    }

    req.authUser = user;
    req.authToken = token;
    return true;
  }
}
