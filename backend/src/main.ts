import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.use(cookieParser());
  // Render sits behind a proxy. Without this, every request looks like it came from the proxy,
  // and per-IP rate limits would apply to all users together.
  // `TRUST_PROXY_HOPS` is how many proxies sit in front of the app: 1 for Render alone, 2 when the
  // browser goes through the Vercel `/api` rewrite (Vercel is a second hop).
  const hops = Number(process.env.TRUST_PROXY_HOPS);
  app.set('trust proxy', Number.isInteger(hops) && hops >= 0 ? hops : 1);

  const raw = process.env.CORS_ORIGIN?.trim();
  const origin =
    raw === undefined || raw === ''
      ? ['http://localhost:3000', 'http://127.0.0.1:3000']
      : raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  app.enableCors({
    origin,
    credentials: true,
  });

  await app.listen(process.env.PORT ?? 4000);
}
bootstrap();
