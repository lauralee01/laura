import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PreferencesController } from './preferences.controller';
import { UserPreferencesService } from './user-preferences.service';

@Module({
  imports: [DatabaseModule],
  controllers: [PreferencesController],
  providers: [UserPreferencesService],
  exports: [UserPreferencesService],
})
export class PreferencesModule {}
