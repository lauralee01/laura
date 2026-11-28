import { Body, Controller, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { getUserId } from '../../common/user/user-id';
import { EmailService, type DraftEmailInput } from './email.service';

type DraftEmailBody = Omit<DraftEmailInput, 'userId'>;

@Controller('tools/email')
export class EmailController {
  constructor(private readonly emailService: EmailService) {}

  @Post('draft')
  async draft(@Req() req: Request, @Body() body: DraftEmailBody) {
    const userId = getUserId(req);
    return this.emailService.draftEmail({ ...body, userId });
  }
}
