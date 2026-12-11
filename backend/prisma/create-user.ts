import 'dotenv/config';
import { isEmail } from 'class-validator';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { Prisma, PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/auth/password';
import { UserRole } from '../src/common/statuses';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  const email = process.env.USER_EMAIL?.trim().toLowerCase();
  const password = process.env.USER_PASSWORD;
  const role = process.env.USER_ROLE ?? UserRole.OWNER;
  if (!url || !url.startsWith('file:')) throw new Error('DATABASE_URL must be a SQLite file URL');
  if (!email || email.length > 254 || !isEmail(email)) throw new Error('USER_EMAIL must be a valid email address');
  if (!password || password.length < 12 || password.length > 128) {
    throw new Error('USER_PASSWORD must be between 12 and 128 characters');
  }
  if (role !== UserRole.OWNER && role !== UserRole.OPERATOR) throw new Error('USER_ROLE must be OWNER or OPERATOR');

  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    await prisma.user.create({ data: { email, passwordHash: await hashPassword(password), role } });
    console.log('User created.');
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') throw new Error('A user with this email already exists');
      throw new Error(`Database rejected user creation (${error.code})`);
    }
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('User creation failed:', error);
  process.exitCode = 1;
});
