export function validateEnvironment(
  env: Record<string, unknown>,
): Record<string, unknown> {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(String(nodeEnv))) {
    throw new Error('NODE_ENV must be development, test, or production');
  }

  const rawPort = String(env.PORT ?? '3000');
  const port = Number(rawPort);
  if (!/^\d+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }

  if (typeof env.FRONTEND_URL !== 'string') {
    throw new Error('FRONTEND_URL must be an explicit HTTP(S) origin');
  }

  let frontendUrl: URL;
  try {
    frontendUrl = new URL(env.FRONTEND_URL);
  } catch {
    throw new Error('FRONTEND_URL must be an explicit HTTP(S) origin');
  }
  if (
    !['http:', 'https:'].includes(frontendUrl.protocol) ||
    frontendUrl.username ||
    frontendUrl.password ||
    frontendUrl.origin !== env.FRONTEND_URL
  ) {
    throw new Error('FRONTEND_URL must be an explicit HTTP(S) origin');
  }

  if (typeof env.DATABASE_URL !== 'string' || !/^file:.+/.test(env.DATABASE_URL)) {
    throw new Error('DATABASE_URL must be a non-empty SQLite file URL');
  }

  if (typeof env.AUTH_JWT_SECRET !== 'string' || Buffer.byteLength(env.AUTH_JWT_SECRET, 'utf8') < 32) {
    throw new Error('AUTH_JWT_SECRET must be at least 32 bytes');
  }

  return { ...env, NODE_ENV: nodeEnv, PORT: port, FRONTEND_URL: frontendUrl.origin };
}
