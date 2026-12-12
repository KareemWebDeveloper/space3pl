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
import { ApprovalStatus, UserRole, WorkflowStatus } from '../src/common/statuses';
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
    expect(order.body).toMatchObject({
      customer: { id: 'customer-ada', name: 'Ada Example' },
      primaryWarehouse: { id: 'warehouse-central', name: 'Central Warehouse' },
      workflows: [],
    });
    expect(order.body.customer).not.toHaveProperty('email');
    expect(order.body.items).toEqual([expect.objectContaining({
      productId: 'product-headphones',
      quantity: 2,
      product: { id: 'product-headphones', name: 'Wireless Headphones', sku: 'HEADPHONES-001' },
      inventory: { quantityOnHand: 1, reservedQuantity: 0, availableQuantity: 1 },
    })]);
    const stock = await request(app.getHttpServer())
      .get('/api/v1/inventory/inventory-east-headphones').auth(token, { type: 'bearer' }).expect(200);
    expect(stock.body).toMatchObject({ quantityOnHand: 5, reservedQuantity: 1, availableQuantity: 4 });
    const empty = await request(app.getHttpServer())
      .get('/api/v1/orders?page=20&limit=2').auth(token, { type: 'bearer' }).expect(200);
    expect(empty.body).toEqual({ data: [], page: 20, limit: 2, total: 10 });
    const list = await request(app.getHttpServer())
      .get('/api/v1/orders?limit=1').auth(token, { type: 'bearer' }).expect(200);
    expect(list.body.data[0]).not.toHaveProperty('customer');
  });

  it('returns dashboard collections with actionable stock and delivery risks', async () => {
    const workflow = await prisma.workflow.create({
      data: {
        id: 'dashboard-workflow',
        name: 'Dashboard approval',
        type: 'ORDER_FULFILLMENT',
        status: WorkflowStatus.WAITING_FOR_APPROVAL,
        executionMode: 'AI',
        orderId: 'order-1042',
      },
    });
    await prisma.approval.create({
      data: {
        id: 'dashboard-approval',
        workflowId: workflow.id,
        status: ApprovalStatus.PENDING,
        title: 'Review fulfillment proposal',
        description: 'Review proposed stock actions.',
        proposedActions: [],
        proposalHash: 'dashboard-proposal-hash',
      },
    });
    const overdueOrder = await prisma.order.findUniqueOrThrow({ where: { id: 'order-1044' } });
    const unverifiedOrder = await prisma.order.findUniqueOrThrow({ where: { id: 'order-1051' } });
    await prisma.order.update({
      where: { id: overdueOrder.id },
      data: { promisedDeliveryAt: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    await prisma.order.update({
      where: { id: unverifiedOrder.id },
      data: { primaryWarehouseId: 'warehouse-east' },
    });

    try {
      await request(app.getHttpServer()).get('/api/v1/dashboard').expect(401);
      const response = await request(app.getHttpServer())
        .get('/api/v1/dashboard')
        .auth(token, { type: 'bearer' })
        .expect(200);
      expect(response.body.pendingApprovals).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'dashboard-approval', orderId: 'order-1042' }),
      ]));
      expect(response.body.activeWorkflows).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: workflow.id, orderId: 'order-1042', status: WorkflowStatus.WAITING_FOR_APPROVAL }),
      ]));
      expect(response.body.recentOrders).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: 'order-1042', itemCount: 1 }),
      ]));
      expect(response.body.atRiskOrders).toEqual(expect.arrayContaining([
        expect.objectContaining({
          id: 'order-1042',
          risks: expect.arrayContaining([
            expect.objectContaining({
              type: 'STOCK_SHORTAGE',
              productId: 'product-headphones',
              requestedQuantity: 2,
              availableQuantity: 1,
            }),
          ]),
        }),
        expect.objectContaining({
          id: 'order-1044',
          risks: expect.arrayContaining([expect.objectContaining({ type: 'OVERDUE_DELIVERY' })]),
        }),
        expect.objectContaining({
          id: 'order-1051',
          risks: expect.arrayContaining([
            expect.objectContaining({
              type: 'INVENTORY_UNVERIFIED',
              productId: 'product-keyboard',
              availableQuantity: null,
            }),
          ]),
        }),
      ]));
    } finally {
      await prisma.order.update({
        where: { id: overdueOrder.id },
        data: { promisedDeliveryAt: overdueOrder.promisedDeliveryAt },
      });
      await prisma.order.update({
        where: { id: unverifiedOrder.id },
        data: { primaryWarehouseId: unverifiedOrder.primaryWarehouseId },
      });
      await prisma.approval.delete({ where: { id: 'dashboard-approval' } });
      await prisma.workflow.delete({ where: { id: workflow.id } });
    }
  });

  it('aggregates each item and only the workflows belonging to the order', async () => {
    await prisma.orderItem.create({
      data: { id: 'extra-item', orderId: 'order-1042', productId: 'product-cable', quantity: 3, unitPriceCents: 1200 },
    });
    await prisma.workflow.createMany({
      data: [
        { id: 'order-workflow', name: 'Order investigation', type: 'ORDER_RISK', status: 'RUNNING', orderId: 'order-1042' },
        { id: 'other-workflow', name: 'Other investigation', type: 'ORDER_RISK', status: 'PENDING', orderId: 'order-1043' },
      ],
    });
    try {
      const response = await request(app.getHttpServer())
        .get('/api/v1/orders/order-1042').auth(token, { type: 'bearer' }).expect(200);
      expect(response.body.items).toEqual(expect.arrayContaining([
        expect.objectContaining({
          product: { id: 'product-cable', name: 'Charging Cable', sku: 'CABLE-001' },
          quantity: 3,
          unitPriceCents: 1200,
          inventory: { quantityOnHand: 10, reservedQuantity: 0, availableQuantity: 10 },
        }),
        expect.objectContaining({
          product: { id: 'product-headphones', name: 'Wireless Headphones', sku: 'HEADPHONES-001' },
          inventory: { quantityOnHand: 1, reservedQuantity: 0, availableQuantity: 1 },
        }),
      ]));
      expect(response.body.items).toHaveLength(2);
      expect(response.body.workflows).toEqual([expect.objectContaining({
        id: 'order-workflow', name: 'Order investigation', type: 'ORDER_RISK', status: 'RUNNING',
      })]);
    } finally {
      await prisma.workflow.deleteMany({ where: { id: { in: ['order-workflow', 'other-workflow'] } } });
      await prisma.orderItem.delete({ where: { id: 'extra-item' } });
    }
  });

  it('uses the primary warehouse stock and represents missing inventory explicitly', async () => {
    const reserved = await request(app.getHttpServer())
      .get('/api/v1/orders/order-1049').auth(token, { type: 'bearer' }).expect(200);
    expect(reserved.body.items[0].inventory).toEqual({
      quantityOnHand: 6, reservedQuantity: 1, availableQuantity: 5,
    });

    await prisma.order.update({ where: { id: 'order-1051' }, data: { primaryWarehouseId: 'warehouse-east' } });
    try {
      const missing = await request(app.getHttpServer())
        .get('/api/v1/orders/order-1051').auth(token, { type: 'bearer' }).expect(200);
      expect(missing.body.primaryWarehouse.id).toBe('warehouse-east');
      expect(missing.body.items[0]).toMatchObject({ productId: 'product-keyboard', inventory: null });
    } finally {
      await prisma.order.update({ where: { id: 'order-1051' }, data: { primaryWarehouseId: 'warehouse-central' } });
    }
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
    expect(response.body.paths['/api/v1/orders/{id}'].get.responses['200'].content['application/json'].schema)
      .toEqual({ $ref: '#/components/schemas/OrderDetailDto' });
    expect(response.body.paths['/api/v1/dashboard'].get.security).toEqual([{ bearer: [] }]);
    expect(response.body.paths['/api/v1/dashboard'].get.responses['200'].content['application/json'].schema)
      .toEqual({ $ref: '#/components/schemas/DashboardDto' });
    expect(response.body.components.schemas.OrderDetailDto.properties.items.items)
      .toEqual({ $ref: '#/components/schemas/OrderDetailItemDto' });
    expect(response.body.components.schemas.OrderDetailDto.properties.workflows.items)
      .toEqual({ $ref: '#/components/schemas/OrderWorkflowDto' });
    expect(response.body.components.schemas.OrderDetailItemDto.properties.inventory)
      .toMatchObject({ nullable: true });
  });
});
