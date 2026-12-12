import 'dotenv/config';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../src/generated/prisma/client';
import { hashPassword } from '../src/auth/password';
import { UserRole } from '../src/common/statuses';

async function main(): Promise<void> {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv !== 'development' && nodeEnv !== 'test') {
    throw new Error('Demo users can only be seeded in development or test');
  }
  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith('file:')) {
    throw new Error('DATABASE_URL must be a SQLite file URL');
  }
  const accounts = [
    { email: 'owner@space3pl.com', password: process.env.SEED_OWNER_PASSWORD, variable: 'SEED_OWNER_PASSWORD' },
    { email: 'owner2@space3pl.com', password: process.env.SEED_OWNER2_PASSWORD, variable: 'SEED_OWNER2_PASSWORD' },
  ];
  const validAccounts = accounts.map(({ email, password, variable }) => {
    if (!password || password.length < 12 || password.length > 128) {
      throw new Error(`${variable} must be between 12 and 128 characters`);
    }
    return { email, password };
  });

  const users = await Promise.all(validAccounts.map(async ({ email, password }) => ({
    email,
    passwordHash: await hashPassword(password),
    role: UserRole.OWNER,
  })));
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    const skipped = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findMany({
        where: { email: { in: users.map((user) => user.email) } },
        select: { email: true },
      });
      for (const user of users) {
        await tx.user.upsert({ where: { email: user.email }, create: user, update: {} });
      }
      return existing.length;
    });
    console.log(`Created ${users.length - skipped} demo owner account(s); skipped ${skipped} existing account(s). Existing accounts were not changed.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Demo user seed failed:', error);
  process.exitCode = 1;
});
