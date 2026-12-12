import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { withAvailability } from '../../inventory/inventory.utils';

@Injectable()
export class OrderAnalysisService {
  constructor(private readonly prisma: PrismaService) {}

  async order(orderId: string, maxRows?: number, client: Prisma.TransactionClient = this.prisma) {
    const order = await client.order.findUnique({
      where: { id: orderId },
      select: {
        id: true, status: true, primaryWarehouseId: true, destinationZone: true, currency: true, promisedDeliveryAt: true,
        items: {
          select: { productId: true, quantity: true }, orderBy: { productId: 'asc' },
          ...(maxRows === undefined ? {} : { take: maxRows + 1 }),
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (maxRows !== undefined && order.items.length > maxRows) {
      throw new Error('Order analysis exceeds the supported result limit');
    }
    return order;
  }

  async inventory(order: Awaited<ReturnType<OrderAnalysisService['order']>>, maxRows?: number, primaryOnly = false,
    client: Prisma.TransactionClient = this.prisma) {
    const stock = await client.warehouseInventory.findMany({
      where: {
        productId: { in: order.items.map((item) => item.productId) },
        ...(primaryOnly ? { warehouseId: order.primaryWarehouseId } : {}),
      },
      select: { productId: true, warehouseId: true, quantityOnHand: true, reservedQuantity: true },
      orderBy: [{ productId: 'asc' }, { warehouseId: 'asc' }],
      ...(maxRows === undefined ? {} : { take: maxRows + 1 }),
    });
    if (maxRows !== undefined && stock.length > maxRows) {
      throw new Error('Inventory analysis exceeds the supported result limit');
    }
    return {
      primaryWarehouseId: order.primaryWarehouseId,
      items: order.items.map((item) => ({
        ...item,
        inventory: stock.filter((entry) => entry.productId === item.productId).map(withAvailability),
      })),
    };
  }

  async routes(order: Awaited<ReturnType<OrderAnalysisService['order']>>, maxRows?: number, origins?: string[],
    client: Prisma.TransactionClient = this.prisma) {
    const routes = await client.transferRoute.findMany({
      where: {
        destinationWarehouseId: order.primaryWarehouseId,
        ...(origins === undefined ? {} : { originWarehouseId: { in: origins } }),
      },
      select: { id: true, originWarehouseId: true, destinationWarehouseId: true, durationHours: true, costCents: true, currency: true },
      orderBy: { id: 'asc' },
      ...(maxRows === undefined ? {} : { take: maxRows + 1 }),
    });
    if (maxRows !== undefined && routes.length > maxRows) throw new Error('Transfer routes exceed the supported result limit');
    return routes;
  }

  async shipping(order: Awaited<ReturnType<OrderAnalysisService['order']>>, maxRows?: number, primaryOnly = false,
    client: Prisma.TransactionClient = this.prisma) {
    const options = await client.shippingOption.findMany({
      where: {
        destinationZone: order.destinationZone,
        ...(primaryOnly ? { warehouseId: order.primaryWarehouseId } : {}),
      },
      select: { id: true, warehouseId: true, destinationZone: true, serviceName: true, durationHours: true, costCents: true, currency: true },
      orderBy: { id: 'asc' },
      ...(maxRows === undefined ? {} : { take: maxRows + 1 }),
    });
    if (maxRows !== undefined && options.length > maxRows) throw new Error('Shipping options exceed the supported result limit');
    return options;
  }

  async logistics(order: Awaited<ReturnType<OrderAnalysisService['order']>>) {
    const [transferRoutes, shippingOptions] = await Promise.all([this.routes(order), this.shipping(order)]);
    return { destinationZone: order.destinationZone, transferRoutes, shippingOptions };
  }
}
