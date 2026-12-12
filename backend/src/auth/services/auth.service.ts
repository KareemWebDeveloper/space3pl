import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '../../common/statuses';
import { PrismaService } from '../../database/prisma.service';
import { verifyPassword } from '../password';

const dummyHash = `scrypt$16384$8$5$${'0'.repeat(32)}$${'0'.repeat(128)}`;

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService, private readonly jwt: JwtService) {}

  async login(email: string, password: string): Promise<{ accessToken: string }> {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    const valid = await verifyPassword(password, user?.passwordHash ?? dummyHash);
    if (!user || !valid || !user.active || (user.role !== UserRole.OWNER && user.role !== UserRole.OPERATOR)) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return { accessToken: await this.jwt.signAsync({ sub: user.id }) };
  }
}
