import { validateEnvironment } from './validate-env';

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
});
