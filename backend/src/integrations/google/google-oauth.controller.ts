import {
  BadRequestException,
  Controller,
  Get,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { Public } from '../../auth/public.decorator';
import { getUserId } from '../../common/user/user-id';
import { GoogleOAuthService } from './google-oauth.service';

@Controller('integrations/google')
export class GoogleOAuthController {
  constructor(
    private readonly googleOAuth: GoogleOAuthService,
    private readonly config: ConfigService,
  ) {}

  /**
   * JSON endpoint the frontend calls (with credentials) before redirecting the user to Google.
   * User id comes from the request (see getUserId).
   */
  @Get('start')
  async start(@Req() req: Request) {
    const userId = getUserId(req);
    const url = await this.googleOAuth.createAuthorizationUrl(userId);
    return { url };
  }

  /**
   * Google redirects the browser here after consent. We exchange the code, save tokens, then send the user back to the Next.js app.
   * Public: the browser arrives from Google. The user is found from the `state` row, not from the cookie.
   */
  @Get('callback')
  @Public()
  async callback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') oauthError: string | undefined,
    @Res({ passthrough: false }) res: Response,
  ) {
    const frontendBase = this.frontendBaseUrl();

    const redirectWith = (path: string) => {
      res.redirect(302, `${frontendBase}${path}`);
    };

    try {
      if (oauthError === 'access_denied') {
        redirectWith('/?google=cancelled');
        return;
      }

      await this.googleOAuth.handleCallback(code, state, oauthError);
      redirectWith('/?google=connected');
    } catch (err) {
      const message =
        err instanceof BadRequestException
          ? err.message
          : err instanceof ServiceUnavailableException
            ? err.message
            : 'oauth_failed';
      redirectWith(
        `/?google=error&reason=${encodeURIComponent(message)}`,
      );
    }
  }

  /**
   * Lets the UI show “Google connected” without exposing tokens.
   */
  @Get('status')
  async status(@Req() req: Request) {
    const userId = getUserId(req);
    const connected = await this.googleOAuth.isConnected(userId);
    return { connected };
  }

  private frontendBaseUrl(): string {
    const raw =
      this.config.get<string>('FRONTEND_URL')?.trim() ||
      'http://localhost:3000';
    return raw.replace(/\/$/, '');
  }
}
