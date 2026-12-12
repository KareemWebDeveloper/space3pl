import { Injectable } from '@nestjs/common';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { PrismaService } from '../../../database/prisma.service';
import type { Prisma } from '../../../generated/prisma/client';
import { page, pagination, requireRecord } from '../../business.utils';
import { withAvailability } from '../../inventory/inventory.utils';

const orderSelect = {
  id: true, customerId: true, primaryWarehouseId: true, status: true, destinationZone: true,
  currency: true, placedAt: true, promisedDeliveryAt: true, createdAt: true, updatedAt: true,
  items: {
    select: { id: true, orderId: true, productId: true, quantity: true, unitPriceCents: true },
    orderBy: { id: 'asc' },
  },
} as const;
const orderDetailSelect = {
  ...orderSelect,
  customer: { select: { id: true, name: true } },
  primaryWarehouse: { select: { id: true, name: true } },
  items: {
    select: {
      ...orderSelect.items.select,
      product: { select: { id: true, name: true, sku: true } },
    },
    orderBy: { id: 'asc' },
  },
  workflows: {
    select: {
      id: true, name: true, type: true, status: true, currentStep: true,
      startedAt: true, completedAt: true, createdAt: true,
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  },
} satisfies Prisma.OrderSelect;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: PaginationDto) {
    return page(this.prisma.order.findMany({ ...pagination(query), select: orderSelect }), this.prisma.order.count(), query);
  }

  async detail(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = requireRecord(await tx.order.findUnique({ where: { id }, select: orderDetailSelect }), 'Order');
      const inventory = await tx.warehouseInventory.findMany({
        where: {
          warehouseId: order.primaryWarehouseId,
          productId: { in: order.items.map((item) => item.productId) },
        },
        select: { productId: true, quantityOnHand: true, reservedQuantity: true },
      });
      const inventoryByProduct = new Map(inventory.map((entry) => [entry.productId, entry]));
      return {
        ...order,
        items: order.items.map((item) => {
          const stock = inventoryByProduct.get(item.productId);
          return {
            ...item,
            inventory: stock ? withAvailability({
              quantityOnHand: stock.quantityOnHand,
              reservedQuantity: stock.reservedQuantity,
            }) : null,
          };
        }),
      };
    });
  }
}
