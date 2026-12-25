import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import { UserPreferencesService } from '../src/preferences/user-preferences.service';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    const end = jest.spyOn(app.get(Pool), 'end');
    await app.close();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('shares one pool and one preferences provider across feature modules', () => {
    expect(app.get(Pool, { each: true })).toHaveLength(1);
    expect(app.get(UserPreferencesService, { each: true })).toHaveLength(1);
  });

  it('/ (GET)', () => {
    return request(app.getHttpServer())
      .get('/')
      .expect(200)
      .expect('Hello World!');
  });
});
