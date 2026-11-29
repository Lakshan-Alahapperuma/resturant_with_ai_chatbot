import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useBodyParser('json', { limit: '10mb' });
  app.setGlobalPrefix('api/v1');

  const uploadsDir = join(process.cwd(), 'uploads');
  mkdirSync(join(uploadsDir, 'menu'), { recursive: true });
  app.useStaticAssets(uploadsDir, { prefix: '/uploads/' });

  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001,http://localhost:3002')
    .split(',')
    .map((o) => o.trim());

  app.enableCors({
    origin: origins,
    credentials: true,
    exposedHeaders: ['x-cart-session'],
  });

  const config = new DocumentBuilder()
    .setTitle('Restaurant Management & AI Ordering API')
    .setDescription('Unified backend API for customer web, mobile, admin portal, KDS, and AI ordering agent')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`Backend API listening on http://0.0.0.0:${port}/api/v1 (Swagger: /api/docs)`);
}

bootstrap();
