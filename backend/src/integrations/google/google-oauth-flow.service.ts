import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { GoogleOAuthConfigService } from './google-oauth-config.service';
import { GoogleOAuthPersistenceService } from './google-oauth-persistence.service';
import { exchangeAuthorizationCodeForTokens } from './google-oauth-token-http';
import {
  userFingerprint as fingerprintUser,
  tryHost,
} from './google-oauth.utils';

/**
 * OAuth consent URL construction and callback handling (code → tokens).
 */
@Injectable()
export class GoogleOAuthFlowService {
  private readonly logger = new Logger(GoogleOAuthFlowService.name);

  constructor(
    private readonly config: GoogleOAuthConfigService,
    private readonly persistence: GoogleOAuthPersistenceService,
  ) {}

  async createAuthorizationUrl(userId: string): Promise<string> {
    this.config.assertConfigured();

    const uid = userId.trim();
    if (!uid) {
      throw new BadRequestException('userId is required');
    }

    const { clientId, redirectUri } = this.config.getClientSecrets();
    const scopes = this.config.getScopes();

    await this.persistence.deleteExpiredOAuthStates();
    const { state, expiresAt } = await this.persistence.insertOAuthState(uid);

    const fp = fingerprintUser(uid);
    this.logger.log(
      `[OAuth] start → Google consent user=${fp} statePrefix=${state.slice(0, 8)}… stateExpiresAt=${expiresAt.toISOString()} redirectHost=${tryHost(redirectUri)}`,
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      state,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    });

    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async handleCallback(
    code: string | undefined,
    state: string | undefined,
    oauthError: string | undefined,
  ): Promise<{ userId: string }> {
    this.config.assertConfigured();

    this.logger.log(
      `[OAuth] callback hit hasCode=${Boolean(code?.trim())} statePrefix=${state?.trim().slice(0, 8) ?? '∅'}… googleError=${oauthError ?? 'none'}`,
    );

    if (oauthError) {
      this.logger.warn(`[OAuth] Google returned error: ${oauthError}`);
      throw new BadRequestException(
        `Google OAuth error: ${oauthError || 'unknown'}`,
      );
    }
    if (!code?.trim() || !state?.trim()) {
      this.logger.warn('[OAuth] callback missing code or state');
      throw new BadRequestException('Missing code or state');
    }

    const userId = await this.persistence.consumeOAuthState(state.trim());
    if (!userId) {
      this.logger.warn(
        `[OAuth] invalid or expired state statePrefix=${state.trim().slice(0, 8)}…`,
      );
      throw new BadRequestException('Invalid or expired OAuth state');
    }

    const fp = fingerprintUser(userId);
    this.logger.log(`[OAuth] state OK, exchanging code user=${fp}`);

    const { clientId, clientSecret, redirectUri } =
      this.config.getClientSecrets();

    const tokens = await exchangeAuthorizationCodeForTokens(this.logger, {
      code: code.trim(),
      clientId,
      clientSecret,
      redirectUri,
    });
    await this.persistence.upsertTokens(userId, tokens);

    this.logger.log(
      `[OAuth] flow complete user=${fp} — user can return to app`,
    );

    return { userId };
  }
}
