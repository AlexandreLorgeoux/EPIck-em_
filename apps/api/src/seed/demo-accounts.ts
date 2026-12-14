import type { PasswordService } from '../auth/password.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';

export const DEMO_ADMIN_EMAIL = 'admin@demo.oracup.test';
export const DEMO_USER_EMAIL = 'spectateur@demo.oracup.test';

// Outside production only: documented in the README, so a local demo
// needs no setting. In production the variables are required.
const LOCAL_PASSWORDS = {
  DEMO_ADMIN_PASSWORD: 'oracup-admin-demo',
  DEMO_USER_PASSWORD: 'oracup-spectateur-demo',
} as const;

const ACCOUNTS = [
  {
    email: DEMO_ADMIN_EMAIL,
    displayName: 'Admin démo',
    role: 'admin',
    adminProfile: true,
    variable: 'DEMO_ADMIN_PASSWORD',
  },
  {
    email: DEMO_USER_EMAIL,
    displayName: 'Spectatrice démo',
    role: 'user',
    adminProfile: false,
    variable: 'DEMO_USER_PASSWORD',
  },
] as const;

export interface DemoAccount {
  email: string;
  // Why it was not created; the password itself is never reported
  skipped?: string;
  id?: string;
}

/**
 * The two accounts a demo signs in with: an admin who enters results and
 * a spectator who predicts. Created, or updated to the current password,
 * on each run. Fictitious like the rest (`.test` addresses), so they are
 * marked synthetic.
 */
export async function demoAccounts(
  prisma: PrismaService,
  passwords: PasswordService,
  env: NodeJS.ProcessEnv = process.env,
): Promise<DemoAccount[]> {
  const production = env.NODE_ENV === 'production';
  const accounts: DemoAccount[] = [];
  for (const { email, displayName, role, adminProfile, variable } of ACCOUNTS) {
    const password =
      env[variable] || (production ? undefined : LOCAL_PASSWORDS[variable]);
    if (!password) {
      accounts.push({ email, skipped: `${variable} is not set` });
      continue;
    }
    if (password.length < 8) {
      accounts.push({
        email,
        skipped: `${variable} must be at least 8 characters`,
      });
      continue;
    }
    const passwordHash = await passwords.hash(password);
    const user = await prisma.user.upsert({
      where: { email },
      update: {
        displayName,
        role,
        adminProfile,
        passwordHash,
        isSynthetic: true,
      },
      create: {
        email,
        displayName,
        role,
        adminProfile,
        passwordHash,
        isSynthetic: true,
      },
    });
    accounts.push({ email, id: user.id });
  }
  return accounts;
}
