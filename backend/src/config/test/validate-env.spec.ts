import { validateEnvironment } from '../validate-env';

describe('validateEnvironment', () => {
  const valid = {
    NODE_ENV: 'test',
    PORT: '3000',
    FRONTEND_URL: 'http://localhost:5173',
    DATABASE_URL: 'file:./dev.db',
    AUTH_JWT_SECRET: 'test-secret-with-at-least-32-bytes',
  };

  it('converts the port while retaining valid configuration', () => {
    expect(validateEnvironment(valid)).toMatchObject({ ...valid, PORT: 3000 });
  });

  it.each(['0', '65536', '3000abc', '-1'])('rejects invalid port %s', (PORT) => {
    expect(() => validateEnvironment({ ...valid, PORT })).toThrow('PORT');
  });

  it.each(['*', 'http://localhost:5173/path', 'https://user:pass@example.com'])(
    'rejects invalid CORS origin %s',
    (FRONTEND_URL) => {
      expect(() => validateEnvironment({ ...valid, FRONTEND_URL })).toThrow('FRONTEND_URL');
    },
  );

  it('rejects a missing SQLite URL', () => {
    expect(() => validateEnvironment({ ...valid, DATABASE_URL: '' })).toThrow('DATABASE_URL');
  });

  it('rejects a missing or short signing secret', () => {
    expect(() => validateEnvironment({ ...valid, AUTH_JWT_SECRET: '' })).toThrow('AUTH_JWT_SECRET');
    expect(() => validateEnvironment({ ...valid, AUTH_JWT_SECRET: 'short' })).toThrow('AUTH_JWT_SECRET');
  });

  it('disables AI by default and requires provider configuration when enabled', () => {
    expect(validateEnvironment(valid)).toMatchObject({
      AI_ENABLED: false, AI_REQUEST_TIMEOUT_MS: 15000, AI_EXECUTION_TIMEOUT_MS: 60000,
      AI_PROVIDER: 'openai', AI_PROVIDER_CALLS_ENABLED: false,
      AI_MAX_MODEL_TURNS: 4, AI_MAX_TOOL_CALLS: 8, AI_PROVIDER_RETRIES: 1,
    });
    expect(() => validateEnvironment({ ...valid, AI_ENABLED: 'yes' })).toThrow('AI_ENABLED');
    expect(() => validateEnvironment({ ...valid, AI_ENABLED: 'true' })).toThrow('OPENAI_API_KEY');
    expect(() => validateEnvironment({ ...valid, AI_ENABLED: 'true', OPENAI_API_KEY: 'test' })).toThrow('OPENAI_MODEL');
    expect(validateEnvironment({ ...valid, AI_ENABLED: 'true', OPENAI_API_KEY: 'test', OPENAI_MODEL: 'model-test' }))
      .toMatchObject({ AI_ENABLED: true });
  });

  it('validates provider selection and the independent provider-call switch', () => {
    expect(validateEnvironment({ ...valid, AI_PROVIDER_CALLS_ENABLED: 'true' }))
      .toMatchObject({ AI_ENABLED: false, AI_PROVIDER_CALLS_ENABLED: true });
    expect(() => validateEnvironment({ ...valid, AI_PROVIDER_CALLS_ENABLED: 'yes' })).toThrow('AI_PROVIDER_CALLS_ENABLED');
    expect(() => validateEnvironment({ ...valid, AI_PROVIDER: 'other' })).toThrow('AI_PROVIDER');
  });

  it.each([
    ['AI_REQUEST_TIMEOUT_MS', '99'], ['AI_EXECUTION_TIMEOUT_MS', '120001'],
    ['AI_MAX_MODEL_TURNS', '2'], ['AI_MAX_MODEL_TURNS', '9'],
    ['AI_MAX_TOOL_CALLS', '1'], ['AI_MAX_TOOL_CALLS', '9'],
    ['AI_PROVIDER_RETRIES', '2'], ['AI_PROVIDER_RETRIES', '-1'],
  ])('rejects invalid AI budget %s=%s', (key, value) => {
    expect(() => validateEnvironment({ ...valid, [key]: value })).toThrow(key);
  });

  it('rejects a request timeout above the total execution timeout', () => {
    expect(() => validateEnvironment({ ...valid, AI_REQUEST_TIMEOUT_MS: '2000', AI_EXECUTION_TIMEOUT_MS: '1000' }))
      .toThrow('AI_REQUEST_TIMEOUT_MS');
  });
});
