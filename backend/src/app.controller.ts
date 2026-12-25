import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AppService } from './app.service';
import { UserPreferencesService } from './chat/user-preferences.service';
import type { UserPrefs, UserPreferencesPatch } from './chat/user-prefs.types';
import { getUserId } from './common/user/user-id';
import { Public } from './auth/public.decorator';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly userPreferences: UserPreferencesService,
  ) {}

  @Get()
  @Public()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('me/preferences')
  async getPreferences(@Req() req: Request): Promise<{ ok: true } & UserPrefs> {
    const userId = getUserId(req);
    const prefs = await this.userPreferences.getUserPrefs(userId);
    return { ok: true, ...prefs };
  }

  @Patch('me/preferences')
  async updatePreferences(
    @Req() req: Request,
    @Body() body: UserPreferencesPatch,
  ): Promise<{ ok: true } & UserPrefs> {
    const userId = getUserId(req);
    const prefs = await this.userPreferences.patchUserPrefs(userId, body);
    return { ok: true, ...prefs };
  }
}
