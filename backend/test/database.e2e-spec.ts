import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../src/generated/prisma/client';
import { verifyPassword } from '../src/auth/password';
import { ActionStatus, ApprovalStatus, ReservationStatus, UserRole, WorkflowStatus } from '../src/common/statuses';

describe('Database migration and demo data', () => {
  let directory: string;
  let prisma: PrismaClient;
  let env: NodeJS.ProcessEnv;
  const prismaCli = join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js');
  const tsxCli = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const runPrisma = (...args: string[]): void => {
    execFileSync(process.execPath, [prismaCli, ...args], { cwd: process.cwd(), env, stdio: 'pipe' });
  };

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'space3pl-db-test-'));
    const url = `file:${join(directory, 'test.db')}`;
    env = { ...process.env, NODE_ENV: 'test', DATABASE_URL: url };
    runPrisma('migrate', 'deploy');
    runPrisma('db', 'seed');
    prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  }, 60000);

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it('provides a shortage with two distinct transfer and shipping choices', async () => {
    const order = await prisma.order.findUniqueOrThrow({
      where: { id: 'order-1042' },
      include: { items: true },
    });
    const item = order.items[0];
    expect(item).toBeDefined();
    if (!item) throw new Error('Seeded order has no item');

    const inventory = await prisma.warehouseInventory.findMany({ where: { productId: item.productId } });
    const primary = inventory.find((entry) => entry.warehouseId === order.primaryWarehouseId);
    expect(item.quantity).toBe(2);
    expect(primary && primary.quantityOnHand - primary.reservedQuantity).toBe(1);
    expect(inventory.filter((entry) => entry.warehouseId !== order.primaryWarehouseId && entry.quantityOnHand - entry.reservedQuantity >= 1)).toHaveLength(2);

    const routes = await prisma.transferRoute.findMany({ where: { destinationWarehouseId: order.primaryWarehouseId } });
    const shipping = await prisma.shippingOption.findMany({
      where: { warehouseId: order.primaryWarehouseId, destinationZone: order.destinationZone },
    });
    const deadlineHours = (order.promisedDeliveryAt.getTime() - order.placedAt.getTime()) / 3600000;
    const east = routes.find((route) => route.originWarehouseId === 'warehouse-east');
    const west = routes.find((route) => route.originWarehouseId === 'warehouse-west');
    const express = shipping.find((option) => option.serviceName === 'Express');
    const standard = shipping.find((option) => option.serviceName === 'Standard');
    expect(east && express && east.durationHours + express.durationHours).toBeLessThanOrEqual(deadlineHours);
    expect(east && standard && east.durationHours + standard.durationHours).toBeGreaterThan(deadlineHours);
    expect(west && express && west.durationHours + express.durationHours).toBeGreaterThan(deadlineHours);
  });

  it('includes an unresolvable shortage, an in-stock control, and two agents', async () => {
    const orders = await prisma.order.findMany({
      where: { id: { in: ['order-1043', 'order-1044'] } },
      include: { items: true },
      orderBy: { id: 'asc' },
    });
    const speaker = orders[0]?.items[0];
    const cable = orders[1]?.items[0];
    expect(speaker).toBeDefined();
    expect(cable).toBeDefined();
    if (!speaker || !cable) throw new Error('Seeded control orders are incomplete');
    const speakerStock = await prisma.warehouseInventory.findMany({ where: { productId: speaker.productId } });
    const cableStock = await prisma.warehouseInventory.findUniqueOrThrow({
      where: { warehouseId_productId: { warehouseId: 'warehouse-central', productId: cable.productId } },
    });
    expect(speakerStock.every((entry) => entry.quantityOnHand - entry.reservedQuantity < speaker.quantity)).toBe(true);
    expect(cableStock.quantityOnHand - cableStock.reservedQuantity).toBeGreaterThanOrEqual(cable.quantity);
    expect(await prisma.agent.count()).toBe(2);
    expect(await prisma.workflow.count()).toBe(0);
    expect(await prisma.approval.count()).toBe(0);
  });

  it('reruns without resetting inventory or duplicating seed data', async () => {
    await prisma.warehouseInventory.update({
      where: { id: 'inventory-central-headphones' },
      data: { quantityOnHand: 3 },
    });
    await prisma.order.update({
      where: { id: 'order-1045' },
      data: { destinationZone: 'ZONE-B' },
    });
    runPrisma('db', 'seed');
    expect((await prisma.warehouseInventory.findUniqueOrThrow({ where: { id: 'inventory-central-headphones' } })).quantityOnHand).toBe(3);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: 'order-1045' } })).destinationZone).toBe('ZONE-B');
    const orders = await prisma.order.findMany({ include: { items: true, customer: true } });
    expect(orders).toHaveLength(10);
    expect(orders.every((order) => order.customer && order.items.length === 1)).toBe(true);
    expect(await prisma.orderItem.count()).toBe(10);
    expect(await prisma.agent.count()).toBe(2);
  }, 60000);

  it('enforces quantities, workflow-scoped approvals, and per-action uniqueness', async () => {
    await expect(prisma.warehouseInventory.update({
      where: { id: 'inventory-central-headphones' },
      data: { reservedQuantity: 4 },
    })).rejects.toThrow();

    const first = await prisma.workflow.create({
      data: { id: 'test-workflow-1', name: 'First', type: 'ORDER_RISK', status: WorkflowStatus.RUNNING, orderId: 'order-1042' },
    });
    const second = await prisma.workflow.create({
      data: { id: 'test-workflow-2', name: 'Second', type: 'ORDER_RISK', status: WorkflowStatus.RUNNING, orderId: 'order-1042' },
    });
    const approval = await prisma.approval.create({
      data: { id: 'test-approval', workflowId: first.id, status: ApprovalStatus.PENDING, title: 'Transfer', description: 'Proposed transfer', proposedActions: [], proposalHash: 'test-hash' },
    });
    const anotherApproval = { workflowId: first.id, status: ApprovalStatus.PENDING, title: 'Another',
      description: 'Another proposal', proposedActions: [], proposalHash: 'another-hash' };
    await expect(prisma.approval.create({ data: anotherApproval })).rejects.toThrow();
    await prisma.approval.create({ data: { ...anotherApproval, status: ApprovalStatus.REJECTED } });
    await expect(prisma.workflowAction.create({
      data: { workflowId: second.id, approvalId: approval.id, actionKey: 'transfer', type: 'TRANSFER', parameters: {}, status: ActionStatus.PENDING },
    })).rejects.toThrow();

    const action = { workflowId: first.id, approvalId: approval.id, actionKey: 'transfer', type: 'TRANSFER', parameters: {}, status: ActionStatus.PENDING };
    const savedAction = await prisma.workflowAction.create({ data: action });
    await expect(prisma.workflowAction.create({ data: action })).rejects.toThrow();

    const reservation = { actionId: savedAction.id, inventoryId: 'inventory-east-headphones', quantity: 1, status: ReservationStatus.ACTIVE };
    await prisma.stockReservation.create({ data: reservation });
    await expect(prisma.stockReservation.create({ data: reservation })).rejects.toThrow();
  });

  it('refuses to seed in production', () => {
    expect(() => execFileSync(process.execPath, [prismaCli, 'db', 'seed'], {
      cwd: process.cwd(),
      env: { ...env, NODE_ENV: 'production' },
      stdio: 'pipe',
    })).toThrow();
  }, 60000);

  it('refuses to seed demo users in production or with missing passwords', async () => {
    const seedEnv = { ...env, SEED_OWNER_PASSWORD: 'first-test-password', SEED_OWNER2_PASSWORD: 'second-test-password' };
    const run = (overrides: NodeJS.ProcessEnv): void => {
      execFileSync(process.execPath, [tsxCli, 'prisma/seed-users.ts'], {
        cwd: process.cwd(), env: { ...seedEnv, ...overrides }, stdio: 'pipe',
      });
    };
    expect(() => run({ NODE_ENV: 'production' })).toThrow();
    expect(() => run({ SEED_OWNER2_PASSWORD: '' })).toThrow();
    expect(await prisma.user.count()).toBe(0);
  }, 60000);

  it('seeds two owners and preserves existing passwords and account state on rerun', async () => {
    const seedEnv = { ...env, SEED_OWNER_PASSWORD: 'first-test-password', SEED_OWNER2_PASSWORD: 'second-test-password' };
    const run = (overrides: NodeJS.ProcessEnv = {}): void => {
      execFileSync(process.execPath, [tsxCli, 'prisma/seed-users.ts'], {
        cwd: process.cwd(), env: { ...seedEnv, ...overrides }, stdio: 'pipe',
      });
    };
    run();
    const first = await prisma.user.findUniqueOrThrow({ where: { email: 'owner@space3pl.com' } });
    const second = await prisma.user.findUniqueOrThrow({ where: { email: 'owner2@space3pl.com' } });
    expect(first.role).toBe(UserRole.OWNER);
    expect(second.role).toBe(UserRole.OWNER);
    expect(await verifyPassword(seedEnv.SEED_OWNER_PASSWORD, first.passwordHash)).toBe(true);
    expect(await verifyPassword(seedEnv.SEED_OWNER2_PASSWORD, second.passwordHash)).toBe(true);
    await prisma.user.update({ where: { id: first.id }, data: { active: false } });
    run({ SEED_OWNER_PASSWORD: 'different-test-password' });
    const existing = await prisma.user.findUniqueOrThrow({ where: { id: first.id } });
    expect(existing.active).toBe(false);
    expect(existing.passwordHash).toBe(first.passwordHash);
    expect(await prisma.user.count()).toBe(2);
  }, 60000);
});
