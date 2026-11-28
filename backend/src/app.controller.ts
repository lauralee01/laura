import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Patch,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppService } from './app.service';
import { UserPreferencesService } from './chat/user-preferences.service';
import {
  isUserTone,
  normalizeMeetingMinutes,
  type UserPrefs,
  type UserTone,
} from './chat/user-prefs.types';
import { getUserId } from './common/user/user-id';
import { Public } from './auth/public.decorator';

type UserPreferencesPatchBody = {
  timeZone?: string;
  location?: string | null;
  tone?: string;
  defaultMeetingMinutes?: number;
};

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
  async getPreferences(@Req() req: Request): Promise<
    { ok: true } & UserPrefs
  > {
    const userId = getUserId(req);
    const prefs = await this.userPreferences.getUserPrefs(userId);
    return { ok: true, ...prefs };
  }

  @Patch('me/preferences')
  async updatePreferences(
    @Req() req: Request,
    @Body() body: UserPreferencesPatchBody,
  ): Promise<{ ok: true } & UserPrefs> {
    const userId = getUserId(req);
    if (!userId) {
      throw new BadRequestException('Missing user');
    }

    if (typeof body?.timeZone === 'string' && body.timeZone.trim()) {
      await this.userPreferences.setTimeZone(
        userId,
        body.timeZone.trim(),
      );
    }

    if (body && 'location' in body) {
      if (body.location === null || body.location === '') {
        await this.userPreferences.clearLocation(userId);
      } else if (typeof body.location === 'string') {
        const loc = body.location.trim();
        if (loc) {
          await this.userPreferences.setLocation(userId, loc);
        } else {
          await this.userPreferences.clearLocation(userId);
        }
      }
    }

    if (typeof body?.tone === 'string') {
      if (!isUserTone(body.tone)) {
        throw new BadRequestException(
          'tone must be one of: warm, concise, casual',
        );
      }
      await this.userPreferences.setTone(
        userId,
        body.tone as UserTone,
      );
    }

    if (body?.defaultMeetingMinutes !== undefined) {
      const minutes = normalizeMeetingMinutes(body.defaultMeetingMinutes);
      if (minutes === null) {
        throw new BadRequestException(
          'defaultMeetingMinutes must be an integer between 15 and 180',
        );
      }
      await this.userPreferences.setDefaultMeetingMinutes(
        userId,
        minutes,
      );
    }

    const prefs = await this.userPreferences.getUserPrefs(userId);
    return { ok: true, ...prefs };
  }
}
