import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync, mkdirSync } from 'fs';
import { AppModule } from './app.module';
import { corsOrigins } from './cors';
import { uploadDir } from './modules/uploads/uploads.controller';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // Stash the raw JSON body (req.rawBody) — the Razorpay webhook
    // signature is an HMAC over the exact bytes received.
    rawBody: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  // WEB_ORIGIN (comma-separated) restricts browser origins in
  // production; unset = allow any origin for LAN dev. See cors.ts.
  app.enableCors({
    origin: corsOrigins(),
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  });
  // Product image uploads (POST /uploads/image) served at /uploads/<file>.
  const dir = uploadDir();
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  app.useStaticAssets(dir, { prefix: '/uploads/' });
  const port = process.env.PORT ?? 3000;
  // 0.0.0.0 so physical phones on the same Wi-Fi can connect via LAN IP.
  await app.listen(port, '0.0.0.0');
  console.log(`ShopOn API listening on http://localhost:${port}`);
  console.log('On a physical phone, use http://<your-computer-LAN-IP>:' + port);
}

bootstrap();
