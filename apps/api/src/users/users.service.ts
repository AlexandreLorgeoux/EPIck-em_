import { Injectable } from '@nestjs/common';
import { publicUser } from '../auth/auth.service.js';
import { byText } from '../common/sort.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({ select: publicUser });
    return users.sort(byText((u) => u.displayName));
  }
}
