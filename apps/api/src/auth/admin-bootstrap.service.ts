import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordService } from './password.service.js';

// Creates the first admin from ADMIN_EMAIL and ADMIN_PASSWORD, since
// self-registration only ever creates plain users. Does nothing once the
// account exists, so the variables can stay set.
@Injectable()
export class AdminBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger('AdminBootstrap');

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
  ) {}

  async onApplicationBootstrap() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password) return;
    if (password.length < 8) {
      this.logger.error(
        'ADMIN_PASSWORD must be at least 8 characters: no admin created',
      );
      return;
    }
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      // Never promote an existing account from the bootstrap: whoever owns
      // that email must enable the admin profile from their own session
      if (!existing.adminProfile) {
        this.logger.warn(
          `${email} exists without the admin profile: sign in with it and enable the admin profile`,
        );
      }
      return;
    }
    await this.prisma.user.create({
      data: {
        email,
        displayName: process.env.ADMIN_DISPLAY_NAME?.trim() || 'Admin',
        role: 'admin',
        adminProfile: true,
        passwordHash: await this.passwords.hash(password),
      },
    });
    this.logger.log(`Created admin account ${email}`);
  }
}
