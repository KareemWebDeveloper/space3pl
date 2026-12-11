import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { PaginationDto } from './business.dto';

const orderSelect = {
  id: true, customerId: true, primaryWarehouseId: true, status: true, destinationZone: true,
  currency: true, placedAt: true, promisedDeliveryAt: true, createdAt: true, updatedAt: true,
  items: {
    select: { id: true, orderId: true, productId: true, quantity: true, unitPriceCents: true },
    orderBy: { id: 'asc' },
  },
} as const;
const inventorySelect = { id: true, warehouseId: true, productId: true, quantityOnHand: true, reservedQuantity: true, updatedAt: true } as const;
const warehouseSelect = { id: true, name: true, location: true, createdAt: true } as const;
const productSelect = { id: true, sku: true, name: true, createdAt: true } as const;
const customerSelect = { id: true, name: true, email: true, createdAt: true } as const;
const routeSelect = { id: true, originWarehouseId: true, destinationWarehouseId: true, durationHours: true, costCents: true, currency: true } as const;
const shippingSelect = { id: true, warehouseId: true, destinationZone: true, serviceName: true, durationHours: true, costCents: true, currency: true } as const;

function requireRecord<T>(record: T | null, resource: string): T {
  if (record === null) throw new NotFoundException(`${resource} not found`);
  return record;
}

async function page<T>(items: PromiseLike<T[]>, count: PromiseLike<number>, query: PaginationDto) {
  const [data, total] = await Promise.all([items, count]);
  return { data, page: query.page, limit: query.limit, total };
}

function pagination(query: PaginationDto) {
  return { skip: (query.page - 1) * query.limit, take: query.limit, orderBy: { id: 'asc' as const } };
}

function withAvailability<T extends { quantityOnHand: number; reservedQuantity: number }>(item: T) {
  return { ...item, availableQuantity: item.quantityOnHand - item.reservedQuantity };
}

@Injectable()
export class BusinessService {
  constructor(private readonly prisma: PrismaService) {}

  orders(query: PaginationDto) {
    return page(this.prisma.order.findMany({ ...pagination(query), select: orderSelect }), this.prisma.order.count(), query);
  }

  async order(id: string) {
    return requireRecord(await this.prisma.order.findUnique({ where: { id }, select: orderSelect }), 'Order');
  }

  async inventory(query: PaginationDto) {
    const result = await page(this.prisma.warehouseInventory.findMany({ ...pagination(query), select: inventorySelect }), this.prisma.warehouseInventory.count(), query);
    return { ...result, data: result.data.map(withAvailability) };
  }

  async inventoryItem(id: string) {
    return withAvailability(requireRecord(await this.prisma.warehouseInventory.findUnique({ where: { id }, select: inventorySelect }), 'Inventory record'));
  }

  warehouses(query: PaginationDto) {
    return page(this.prisma.warehouse.findMany({ ...pagination(query), select: warehouseSelect }), this.prisma.warehouse.count(), query);
  }

  async warehouse(id: string) {
    return requireRecord(await this.prisma.warehouse.findUnique({ where: { id }, select: warehouseSelect }), 'Warehouse');
  }

  products(query: PaginationDto) {
    return page(this.prisma.product.findMany({ ...pagination(query), select: productSelect }), this.prisma.product.count(), query);
  }

  async product(id: string) {
    return requireRecord(await this.prisma.product.findUnique({ where: { id }, select: productSelect }), 'Product');
  }

  transferRoutes(query: PaginationDto) {
    return page(this.prisma.transferRoute.findMany({ ...pagination(query), select: routeSelect }), this.prisma.transferRoute.count(), query);
  }

  shippingOptions(query: PaginationDto) {
    return page(this.prisma.shippingOption.findMany({ ...pagination(query), select: shippingSelect }), this.prisma.shippingOption.count(), query);
  }

  customers(query: PaginationDto) {
    return page(this.prisma.customer.findMany({ ...pagination(query), select: customerSelect }), this.prisma.customer.count(), query);
  }

  async customer(id: string) {
    return requireRecord(await this.prisma.customer.findUnique({ where: { id }, select: customerSelect }), 'Customer');
  }
}
