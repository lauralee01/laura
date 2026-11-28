import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { assertTrustedOrigin } from '../common/origin';
import { AuthService, normalizeEmail } from './auth.service';
import { AuthSessionService } from './auth-session.service';
import { clearAuthCookie, readAuthCookie, setAuthCookie } from './auth-cookie';
import { Public } from './public.decorator';
import { RateLimiter } from './rate-limiter';
import type { AuthedRequest } from './auth.types';

const MINUTE = 60 * 1000;
const FIFTEEN_MINUTES = 15 * MINUTE;
const HOUR = 60 * MINUTE;

type RequestBody = Record<string, unknown> | undefined;

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: AuthSessionService,
    private readonly limiter: RateLimiter,
  ) {}

  @Post('check-email')
  @HttpCode(HttpStatus.OK)
  @Public()
  async checkEmail(@Req() req: Request, @Body() body: RequestBody) {
    this.limitRequest(`ip:check-email:${req.ip}`, 20, FIFTEEN_MINUTES);
    const email = normalizeEmail(body?.email);
    if (!email) {
      return { exists: false };
    }
    return { exists: await this.auth.emailHasAccount(email) };
  }

  @Post('signup')
  @Public()
  async signup(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RequestBody,
  ) {
    assertTrustedOrigin(req);
    this.limitRequest(`ip:signup:${req.ip}`, 10, HOUR);

    const result = await this.auth.signup(
      body?.email,
      body?.password,
      req.headers['user-agent'],
    );
    setAuthCookie(res, result.token, result.expiresAt);
    return { user: result.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Public()
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: RequestBody,
  ) {
    assertTrustedOrigin(req);
    this.limitRequest(`ip:login:${req.ip}`, 30, FIFTEEN_MINUTES);
    const email = normalizeEmail(body?.email);
    if (email) {
      this.limitRequest(`email:login:${email}`, 10, FIFTEEN_MINUTES);
    }

    if (typeof body?.password !== 'string') {
      throw new UnauthorizedException("Email or password didn't match.");
    }

    const result = await this.auth.login(
      body?.email,
      body.password,
      req.headers['user-agent'],
    );
    if (!result) {
      throw new UnauthorizedException("Email or password didn't match.");
    }

    setAuthCookie(res, result.token, result.expiresAt);
    return { user: result.user };
  }

  /** Public so a stale cookie can still be cleared. */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Public()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    assertTrustedOrigin(req);
    const token = readAuthCookie(req);
    if (token) {
      await this.sessions.revokeToken(token);
    }
    clearAuthCookie(res);
    return { ok: true };
  }

  @Get('me')
  me(@Req() req: AuthedRequest) {
    return { user: req.authUser };
  }

  @Post('password')
  @HttpCode(HttpStatus.OK)
  async changePassword(@Req() req: AuthedRequest, @Body() body: RequestBody) {
    assertTrustedOrigin(req);
    const user = req.authUser;
    const token = req.authToken;
    if (!user || !token) {
      throw new UnauthorizedException();
    }
    this.limitRequest(`user:password:${user.id}`, 10, HOUR);

    await this.auth.changePassword(
      user.id,
      body?.currentPassword,
      body?.newPassword,
      token,
    );
    return { ok: true };
  }

  private limitRequest(key: string, limit: number, windowMs: number): void {
    if (!this.limiter.allow(key, limit, windowMs)) {
      throw new HttpException(
        'Too many attempts. Try again in a few minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
