import { config } from 'dotenv';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { seedDemo } from './demo.js';

// npm run db:seed -w apps/api: replaces the demo in the database pointed
// to by DATABASE_URL (see demo.ts). Passwords are never printed.
config({ path: ['.env', '../../.env'], quiet: true });

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
try {
  const { removed, accounts, tournaments } = await seedDemo(app);
  if (removed) console.log(`Removed the previous demo: ${removed} tournaments`);
  for (const t of tournaments) {
    console.log(
      `/tournaments/${t.slug}: ${t.results} results, ${t.predictions} predictions`,
    );
  }
  for (const account of accounts) {
    console.log(
      account.skipped
        ? `No account ${account.email}: ${account.skipped}`
        : `Account ${account.email} is ready`,
    );
  }
} finally {
  await app.close();
}
