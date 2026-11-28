import { Body, Controller, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { getUserId } from '../../common/user/user-id';
import { CalendarService } from './calendar.service';
import type {
  CreateCalendarEventInput,
  ListCalendarEventsInput,
} from './calendar.types';

type CreateCalendarEventBody = Omit<CreateCalendarEventInput, 'userId'>;
type ListCalendarEventsBody = Omit<ListCalendarEventsInput, 'userId'>;

@Controller('tools/calendar')
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Post('create')
  async create(@Req() req: Request, @Body() body: CreateCalendarEventBody) {
    const userId = getUserId(req);
    return this.calendarService.createEvent({ ...body, userId });
  }

  @Post('list')
  async list(@Req() req: Request, @Body() body: ListCalendarEventsBody) {
    const userId = getUserId(req);
    return this.calendarService.listEvents({ ...body, userId });
  }
}
