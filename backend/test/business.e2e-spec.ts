import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApplication } from '../src/app';
import { UserRole } from '../src/common/statuses';
import { PrismaService } from '../src/database/prisma.service';

describe('Authenticated business APIs', () => {
  let directory: string;
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  const password = 'a-test-password-123';
  const email = 'owner@example.com';

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'space3pl-api-test-'));
    const url = `file:${join(directory, 'test.db')}`;
    const env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url, USER_EMAIL: email, USER_PASSWORD: password };
    const cli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
    execFileSync(process.execPath, [cli, 'migrate', 'deploy'], { env, stdio: 'pipe' });
    execFileSync(process.execPath, [cli, 'db', 'seed'], { env, stdio: 'pipe' });
    const tsx = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
    execFileSync(process.execPath, [tsx, 'prisma/create-user.ts'], { env, stdio: 'pipe' });
    expect(() => execFileSync(process.execPath, [tsx, 'prisma/create-user.ts'], { env, stdio: 'pipe' })).toThrow();

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useFactory({ factory: () => new PrismaService(new ConfigService({ DATABASE_URL: url })) })
      .compile();
    app = moduleRef.createNestApplication();
    configureApplication(app);
    await app.init();
    prisma = app.get(PrismaService);
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'OWNER@example.com', password })
      .expect(200);
    token = response.body.accessToken;
    expect(token).toEqual(expect.any(String));
  }, 60000);

  afterAll(async () => {
    if (app) await app.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  const collections = [
    'orders', 'inventory', 'warehouses', 'products', 'transfer-routes', 'shipping-options', 'customers',
  ];

  it.each(collections)('requires authentication for %s and returns a paginated collection', async (resource) => {
    await request(app.getHttpServer()).get(`/api/v1/${resource}`).expect(401);
    const response = await request(app.getHttpServer())
      .get(`/api/v1/${resource}?page=1&limit=2`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(response.body).toEqual({
      data: expect.any(Array), page: 1, limit: 2, total: expect.any(Number),
    });
    expect(response.body.data).toHaveLength(2);
    expect(response.body.total).toBeGreaterThanOrEqual(2);
  });

  it.each([
    ['orders', 'order-1042'],
    ['inventory', 'inventory-central-headphones'],
    ['warehouses', 'warehouse-central'],
    ['products', 'product-headphones'],
    ['customers', 'customer-ada'],
  ])('returns %s detail and reports missing records', async (resource, id) => {
    await request(app.getHttpServer()).get(`/api/v1/${resource}/${id}`).expect(401);
    const response = await request(app.getHttpServer())
      .get(`/api/v1/${resource}/${id}`).auth(token, { type: 'bearer' }).expect(200);
    expect(response.body.id).toBe(id);
    await request(app.getHttpServer())
      .get(`/api/v1/${resource}/missing`).auth(token, { type: 'bearer' }).expect(404);
  });

  it('returns order items, calculated stock, and an empty page', async () => {
    const order = await request(app.getHttpServer())
      .get('/api/v1/orders/order-1042').auth(token, { type: 'bearer' }).expect(200);
    expect(order.body.items).toEqual([expect.objectContaining({ productId: 'product-headphones', quantity: 2 })]);
    const stock = await request(app.getHttpServer())
      .get('/api/v1/inventory/inventory-east-headphones').auth(token, { type: 'bearer' }).expect(200);
    expect(stock.body).toMatchObject({ quantityOnHand: 5, reservedQuantity: 1, availableQuantity: 4 });
    const empty = await request(app.getHttpServer())
      .get('/api/v1/orders?page=20&limit=2').auth(token, { type: 'bearer' }).expect(200);
    expect(empty.body).toEqual({ data: [], page: 20, limit: 2, total: 10 });
  });

  it.each(['page=0', 'limit=101', 'page=abc', 'extra=1'])('rejects invalid pagination: %s', async (query) => {
    await request(app.getHttpServer()).get(`/api/v1/orders?${query}`).auth(token, { type: 'bearer' }).expect(400);
  });

  it('rejects invalid credentials and tokens', async () => {
    await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: 'wrong' }).expect(401);
    await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email: 'missing@example.com', password }).expect(401);
    await request(app.getHttpServer()).get('/api/v1/orders').auth(`${token}broken`, { type: 'bearer' }).expect(401);
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const expired = await app.get(JwtService).signAsync({ sub: user.id }, { expiresIn: -1 });
    await request(app.getHttpServer()).get('/api/v1/orders').auth(expired, { type: 'bearer' }).expect(401);
    await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password, extra: true }).expect(400);
  });

  it('checks the current user status and role on each request', async () => {
    await prisma.user.update({ where: { email }, data: { active: false } });
    await request(app.getHttpServer()).get('/api/v1/orders').auth(token, { type: 'bearer' }).expect(401);
    await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password }).expect(401);
    await prisma.user.update({ where: { email }, data: { active: true, role: 'INVALID' } });
    await request(app.getHttpServer()).get('/api/v1/orders').auth(token, { type: 'bearer' }).expect(403);
    await prisma.user.update({ where: { email }, data: { role: UserRole.OPERATOR } });
    await request(app.getHttpServer()).get('/api/v1/orders').auth(token, { type: 'bearer' }).expect(200);
  });

  it('limits repeated login attempts', async () => {
    let status = 0;
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ email, password: 'wrong' });
      status = response.status;
      if (status === 429) break;
    }
    expect(status).toBe(429);
  });

  it('documents authentication and the paginated response', async () => {
    const response = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(response.body.components.securitySchemes).toHaveProperty('bearer');
    expect(response.body.paths['/api/v1/orders'].get.security).toEqual([{ bearer: [] }]);
    expect(response.body.paths['/api/v1/orders'].get.responses['200'].content['application/json'].schema)
      .toMatchObject({ required: ['data', 'page', 'limit', 'total'] });
  });
});
