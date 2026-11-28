import { Injectable } from '@nestjs/common';
import { GoogleOAuthCredentialsService } from './google-oauth-credentials.service';
import { GoogleOAuthFlowService } from './google-oauth-flow.service';
import { GoogleOAuthPersistenceService } from './google-oauth-persistence.service';
import type { OAuth2Client } from 'google-auth-library';
import type { GoogleCredentials } from './google-oauth.types';
import { userFingerprint as fingerprintUser } from './google-oauth.utils';

export type { GoogleCredentials } from './google-oauth.types';

/**
 * Public facade: session token lookup, OAuth2 client for APIs, consent flow.
 * Implementation is split across config, credentials, flow, and persistence services.
 */
@Injectable()
export class GoogleOAuthService {
  constructor(
    private readonly persistence: GoogleOAuthPersistenceService,
    private readonly credentials: GoogleOAuthCredentialsService,
    private readonly flow: GoogleOAuthFlowService,
  ) { }

  async getCredentialsForUser(
    userId: string,
  ): Promise<GoogleCredentials | null> {
    return this.persistence.loadCredentials(userId);
  }

  async isConnected(userId: string): Promise<boolean> {
    const uid = userId.trim();
    if (!uid) return false;
    const tokens = await this.getCredentialsForUser(uid);

    return tokens !== null;
  }

  async getOAuth2ClientForUser(userId: string): Promise<OAuth2Client> {
    return this.credentials.getOAuth2ClientForUser(userId);
  }

  async createAuthorizationUrl(userId: string): Promise<string> {
    return this.flow.createAuthorizationUrl(userId);
  }

  async handleCallback(
    code: string | undefined,
    state: string | undefined,
    oauthError: string | undefined,
  ): Promise<{ userId: string }> {
    return this.flow.handleCallback(code, state, oauthError);
  }

  /** Stable fingerprint of the user id for logs */
  userFingerprint(userId: string): string {
    return fingerprintUser(userId);
  }
}
