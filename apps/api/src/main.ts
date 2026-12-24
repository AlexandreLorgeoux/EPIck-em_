import { config } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { apiVersion } from './api-version.js';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { setupOpenApi } from './openapi.js';

// Local dev reads the repo-root .env; in Docker/CI the variables are injected
config({ path: ['.env', '../../.env'], quiet: true });

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  // Swagger UI at /docs, the OpenAPI JSON at /docs-json
  setupOpenApi(app, apiVersion);
  await app.listen(process.env.API_PORT ?? 4000);
}
await bootstrap();
