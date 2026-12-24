import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { apiVersion } from './api-version.js';
import { AppModule } from './app.module.js';
import { buildOpenApi } from './openapi.js';

// Writes the OpenAPI document to the file given (npm run openapi), from
// the built app so the Nest CLI plugin has added the DTO properties.
// Preview mode reads the modules without creating the providers: no
// database is needed.
async function generate(file: string) {
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: false,
  });
  const document = buildOpenApi(app, apiVersion);
  writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
}

const file = process.argv[2];
if (!file) throw new Error('Usage: node dist/generate-openapi.js <file>');
await generate(file);
