import { existsSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { serveAuthPages } from './auth/auth-pages.js';
import { explainUnreadableRequests } from './request-errors.js';
import { securityHeaders } from './security-headers.js';
import { serveWeb } from './serve-web.js';

if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  explainUnreadableRequests(app);
  securityHeaders(app);
  serveAuthPages(app);
  serveWeb(app);
  app.setGlobalPrefix('api');
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
