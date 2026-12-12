import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app';
import { PrismaService } from '../src/database/prisma.service';

describe('Application foundation', () => {
  let app: INestApplication;
  let directory: string;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'space3pl-app-test-'));
    const url = `file:${join(directory, 'test.db')}`;
    const cli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
    execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
      env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: url }, stdio: 'pipe',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useFactory({ factory: () => new PrismaService(new ConfigService({ DATABASE_URL: url })) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
  }, 60000);

  afterAll(async () => {
    if (app)     if (app) await app.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it('serves the versioned health endpoint', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('exposes an OpenAPI document for the health endpoint', async () => {
    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(response.body.paths).toHaveProperty('/api/v1/health');
  });

  it('can query the SQLite database through the Prisma service', async () => {
    const rows = await app.get(PrismaService).$queryRaw`SELECT 1 AS value`;
    expect(rows).toEqual([{ value: 1n }]);
  });

  it('does not expose workflow endpoints before authorization exists', async () => {
    await request(app.getHttpServer()).post('/api/v1/workflows').expect(404);
  });
});
