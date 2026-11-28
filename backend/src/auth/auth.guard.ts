import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { readAuthCookie } from './auth-cookie';
import type { AuthedRequest } from './auth.types';

/** Accepts only requests with a live sign-in cookie. Attaches `authUser` and `authToken`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly sessions: AuthSessionService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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
