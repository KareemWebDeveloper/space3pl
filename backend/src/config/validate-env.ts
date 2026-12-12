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

  const enabled = env.AI_ENABLED ?? 'false';
  if (enabled !== 'true' && enabled !== 'false') throw new Error('AI_ENABLED must be true or false');
  const providerCallsEnabled = env.AI_PROVIDER_CALLS_ENABLED ?? 'false';
  if (providerCallsEnabled !== 'true' && providerCallsEnabled !== 'false') {
    throw new Error('AI_PROVIDER_CALLS_ENABLED must be true or false');
  }
  const provider = env.AI_PROVIDER ?? 'openai';
  if (provider !== 'openai') throw new Error('AI_PROVIDER must be openai');
  if (enabled === 'true') {
    if (typeof env.OPENAI_API_KEY !== 'string' || !env.OPENAI_API_KEY.trim()) throw new Error('OPENAI_API_KEY is required when AI is enabled');
    if (typeof env.OPENAI_MODEL !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(env.OPENAI_MODEL)) {
      throw new Error('OPENAI_MODEL must be a valid model identifier when AI is enabled');
    }
  }
  const integer = (name: string, fallback: number, min: number, max: number): number => {
    const raw = String(env[name] ?? fallback);
    const value = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
      throw new Error(`${name} must be an integer between ${min} and ${max}`);
    }
    return value;
  };
  const requestTimeout = integer('AI_REQUEST_TIMEOUT_MS', 15000, 100, 30000);
  const executionTimeout = integer('AI_EXECUTION_TIMEOUT_MS', 60000, 1000, 120000);
  if (requestTimeout > executionTimeout) throw new Error('AI_REQUEST_TIMEOUT_MS cannot exceed AI_EXECUTION_TIMEOUT_MS');

  return {
    ...env, NODE_ENV: nodeEnv, PORT: port, FRONTEND_URL: frontendUrl.origin, AI_ENABLED: enabled === 'true',
    AI_PROVIDER: provider, AI_PROVIDER_CALLS_ENABLED: providerCallsEnabled === 'true',
    AI_REQUEST_TIMEOUT_MS: requestTimeout, AI_EXECUTION_TIMEOUT_MS: executionTimeout,
    AI_MAX_MODEL_TURNS: integer('AI_MAX_MODEL_TURNS', 4, 3, 8),
    AI_MAX_TOOL_CALLS: integer('AI_MAX_TOOL_CALLS', 8, 2, 8),
    AI_PROVIDER_RETRIES: integer('AI_PROVIDER_RETRIES', 1, 0, 1),
  };
}
