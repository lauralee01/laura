import { DatabaseModule } from '../database/database.module';
import { Module } from '@nestjs/common';
import { WritingDeskController } from './writing-desk.controller';
import { WritingDeskService } from './writing-desk.service';

@Module({
  imports: [DatabaseModule],
  controllers: [WritingDeskController],
  providers: [WritingDeskService],
  exports: [WritingDeskService],
})
export class WritingDeskModule {}
