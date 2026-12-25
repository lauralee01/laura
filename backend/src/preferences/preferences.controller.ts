import { Body, Controller, Get, Patch, Req } from '@nestjs/common';
import type { Request } from 'express';
import { UserPreferencesService } from './user-preferences.service';
import type { UserPrefs, UserPreferencesPatch } from './user-prefs.types';
import { getUserId } from '../common/user/user-id';

@Controller('me/preferences')
export class PreferencesController {
  constructor(private readonly userPreferences: UserPreferencesService) {}

  @Get()
  async getPreferences(@Req() req: Request): Promise<{ ok: true } & UserPrefs> {
    const userId = getUserId(req);
    const prefs = await this.userPreferences.getUserPrefs(userId);
    return { ok: true, ...prefs };
  }

  @Patch()
  async updatePreferences(
    @Req() req: Request,
    @Body() body: UserPreferencesPatch,
  ): Promise<{ ok: true } & UserPrefs> {
    const userId = getUserId(req);
    const prefs = await this.userPreferences.patchUserPrefs(userId, body);
    return { ok: true, ...prefs };
  }
}
