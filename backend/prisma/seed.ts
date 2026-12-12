import 'dotenv/config';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '../src/generated/prisma/client';
import { AgentStatus, OrderStatus } from '../src/common/statuses';
import { inventoryAgent } from '../src/agents/inventory/inventory.agent';
import { logisticsAgent } from '../src/agents/logistics/logistics.agent';

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seed data must not be loaded in production');
  }
  const url = process.env.DATABASE_URL;
  if (!url || !url.startsWith('file:')) {
    throw new Error('DATABASE_URL must be a SQLite file URL');
  }

  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    await prisma.$transaction(async (tx) => {
      for (const agent of [
        {
          id: inventoryAgent.id,
          name: inventoryAgent.name,
          role: inventoryAgent.role,
          description: 'Investigates shortages and available stock at alternative warehouses.',
        },
        {
          id: logisticsAgent.id,
          name: logisticsAgent.name,
          role: logisticsAgent.role,
          description: 'Evaluates transfer routes, shipping costs, and delivery risks.',
        },
      ]) {
        await tx.agent.upsert({
          where: { id: agent.id },
          create: { ...agent, status: AgentStatus.IDLE },
          update: {},
        });
      }

      for (const customer of [
        { id: 'customer-ada', name: 'Ada Example', email: 'ada@example.com' },
        { id: 'customer-sam', name: 'Sam Example', email: 'sam@example.com' },
        { id: 'customer-lee', name: 'Lee Example', email: 'lee@example.com' },
        { id: 'customer-jordan', name: 'Jordan Example', email: 'jordan@example.com' },
        { id: 'customer-morgan', name: 'Morgan Example', email: 'morgan@example.com' },
        { id: 'customer-riley', name: 'Riley Example', email: 'riley@example.com' },
        { id: 'customer-taylor', name: 'Taylor Example', email: 'taylor@example.com' },
      ]) {
        await tx.customer.upsert({ where: { id: customer.id }, create: customer, update: {} });
      }

      for (const product of [
        { id: 'product-headphones', sku: 'HEADPHONES-001', name: 'Wireless Headphones' },
        { id: 'product-speaker', sku: 'SPEAKER-001', name: 'Portable Speaker' },
        { id: 'product-cable', sku: 'CABLE-001', name: 'Charging Cable' },
        { id: 'product-charger', sku: 'CHARGER-001', name: 'USB Charger' },
        { id: 'product-keyboard', sku: 'KEYBOARD-001', name: 'Wireless Keyboard' },
      ]) {
        await tx.product.upsert({ where: { id: product.id }, create: product, update: {} });
      }

      for (const warehouse of [
        { id: 'warehouse-central', name: 'Central Warehouse', location: 'Central' },
        { id: 'warehouse-east', name: 'East Warehouse', location: 'East' },
        { id: 'warehouse-west', name: 'West Warehouse', location: 'West' },
      ]) {
        await tx.warehouse.upsert({ where: { id: warehouse.id }, create: warehouse, update: {} });
      }

      for (const inventory of [
        { id: 'inventory-central-headphones', warehouseId: 'warehouse-central', productId: 'product-headphones', quantityOnHand: 1, reservedQuantity: 0 },
        { id: 'inventory-east-headphones', warehouseId: 'warehouse-east', productId: 'product-headphones', quantityOnHand: 5, reservedQuantity: 1 },
        { id: 'inventory-west-headphones', warehouseId: 'warehouse-west', productId: 'product-headphones', quantityOnHand: 8, reservedQuantity: 0 },
        { id: 'inventory-central-speaker', warehouseId: 'warehouse-central', productId: 'product-speaker', quantityOnHand: 0, reservedQuantity: 0 },
        { id: 'inventory-east-speaker', warehouseId: 'warehouse-east', productId: 'product-speaker', quantityOnHand: 0, reservedQuantity: 0 },
        { id: 'inventory-west-speaker', warehouseId: 'warehouse-west', productId: 'product-speaker', quantityOnHand: 0, reservedQuantity: 0 },
        { id: 'inventory-central-cable', warehouseId: 'warehouse-central', productId: 'product-cable', quantityOnHand: 10, reservedQuantity: 0 },
        { id: 'inventory-central-charger', warehouseId: 'warehouse-central', productId: 'product-charger', quantityOnHand: 6, reservedQuantity: 1 },
        { id: 'inventory-east-charger', warehouseId: 'warehouse-east', productId: 'product-charger', quantityOnHand: 8, reservedQuantity: 0 },
        { id: 'inventory-central-keyboard', warehouseId: 'warehouse-central', productId: 'product-keyboard', quantityOnHand: 1, reservedQuantity: 0 },
        { id: 'inventory-west-keyboard', warehouseId: 'warehouse-west', productId: 'product-keyboard', quantityOnHand: 5, reservedQuantity: 0 },
      ]) {
        await tx.warehouseInventory.upsert({
          where: { id: inventory.id },
          create: inventory,
          update: {},
        });
      }

      for (const route of [
        { id: 'route-east-central', originWarehouseId: 'warehouse-east', destinationWarehouseId: 'warehouse-central', durationHours: 10, costCents: 1200, currency: 'USD' },
        { id: 'route-west-central', originWarehouseId: 'warehouse-west', destinationWarehouseId: 'warehouse-central', durationHours: 34, costCents: 700, currency: 'USD' },
      ]) {
        await tx.transferRoute.upsert({ where: { id: route.id }, create: route, update: {} });
      }

      for (const option of [
        { id: 'shipping-central-standard', warehouseId: 'warehouse-central', destinationZone: 'ZONE-A', serviceName: 'Standard', durationHours: 18, costCents: 500, currency: 'USD' },
        { id: 'shipping-central-express', warehouseId: 'warehouse-central', destinationZone: 'ZONE-A', serviceName: 'Express', durationHours: 8, costCents: 1500, currency: 'USD' },
      ]) {
        await tx.shippingOption.upsert({ where: { id: option.id }, create: option, update: {} });
      }

      const placedAt = new Date();
      const promisedDeliveryAt = new Date(placedAt.getTime() + 24 * 60 * 60 * 1000);
      for (const order of [
        { id: 'order-1042', customerId: 'customer-ada', productId: 'product-headphones', quantity: 2, unitPriceCents: 7500 },
        { id: 'order-1043', customerId: 'customer-sam', productId: 'product-speaker', quantity: 1, unitPriceCents: 5000 },
        { id: 'order-1044', customerId: 'customer-lee', productId: 'product-cable', quantity: 2, unitPriceCents: 1200 },
        { id: 'order-1045', customerId: 'customer-jordan', productId: 'product-charger', quantity: 1, unitPriceCents: 2500 },
        { id: 'order-1046', customerId: 'customer-morgan', productId: 'product-keyboard', quantity: 2, unitPriceCents: 6000 },
        { id: 'order-1047', customerId: 'customer-riley', productId: 'product-headphones', quantity: 1, unitPriceCents: 7500 },
        { id: 'order-1048', customerId: 'customer-taylor', productId: 'product-cable', quantity: 3, unitPriceCents: 1200 },
        { id: 'order-1049', customerId: 'customer-ada', productId: 'product-charger', quantity: 6, unitPriceCents: 2500 },
        { id: 'order-1050', customerId: 'customer-sam', productId: 'product-speaker', quantity: 2, unitPriceCents: 5000 },
        { id: 'order-1051', customerId: 'customer-lee', productId: 'product-keyboard', quantity: 1, unitPriceCents: 6000 },
      ]) {
        const { productId, quantity, unitPriceCents, ...orderData } = order;
        await tx.order.upsert({
          where: { id: order.id },
          create: {
            ...orderData,
            primaryWarehouseId: 'warehouse-central',
            status: OrderStatus.PENDING,
            destinationZone: 'ZONE-A',
            currency: 'USD',
            placedAt,
            promisedDeliveryAt,
          },
          update: {},
        });
        await tx.orderItem.upsert({
          where: { id: `item-${order.id}` },
          create: { id: `item-${order.id}`, orderId: order.id, productId, quantity, unitPriceCents },
          update: {},
        });
      }
    });
    console.log('Demo data seeded. Existing records were not reset.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Demo seed failed:', error);
  process.exitCode = 1;
});
