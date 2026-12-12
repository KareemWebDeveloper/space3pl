import { Injectable } from '@nestjs/common';
import { ApprovalStatus, OrderStatus } from '../common/statuses';
import { PrismaService } from '../database/prisma.service';
import { withAvailability } from '../business/inventory/inventory.utils';
import { ACTIVE_STATUSES, WORKFLOW_TYPE } from '../workflows/workflow.constants';
import type { DashboardRiskDto } from './dashboard.dto';

const DASHBOARD_LIST_LIMIT = 10;

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async get() {
    const [pendingApprovals, activeWorkflows, recentOrders, atRiskOrders] = await Promise.all([
      this.prisma.approval.findMany({
        where: { status: ApprovalStatus.PENDING },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: DASHBOARD_LIST_LIMIT,
        select: {
          id: true,
          workflowId: true,
          status: true,
          title: true,
          description: true,
          createdAt: true,
          workflow: { select: { orderId: true } },
        },
      }),
      this.prisma.workflow.findMany({
        where: { type: WORKFLOW_TYPE, status: { in: ACTIVE_STATUSES } },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: DASHBOARD_LIST_LIMIT,
        select: {
          id: true,
          name: true,
          type: true,
          status: true,
          executionMode: true,
          currentStep: true,
          orderId: true,
          createdAt: true,
          updatedAt: true,
          order: { select: { status: true, customer: { select: { name: true } } } },
        },
      }),
      this.prisma.order.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: DASHBOARD_LIST_LIMIT,
        select: {
          id: true,
          status: true,
          placedAt: true,
          promisedDeliveryAt: true,
          createdAt: true,
          customer: { select: { id: true, name: true } },
          primaryWarehouse: { select: { id: true, name: true } },
          items: { select: { id: true } },
        },
      }),
      this.atRiskOrders(),
    ]);

    return {
      pendingApprovals: pendingApprovals.map(({ workflow, ...approval }) => ({
        ...approval,
        orderId: workflow.orderId,
      })),
      activeWorkflows: activeWorkflows.map(({ order, ...workflow }) => ({
        ...workflow,
        orderStatus: order.status,
        customerName: order.customer.name,
      })),
      recentOrders: recentOrders.map(({ items, ...order }) => ({
        ...order,
        itemCount: items.length,
      })),
      atRiskOrders,
    };
  }

  private async atRiskOrders() {
    const orders = await this.prisma.order.findMany({
      where: { status: OrderStatus.PENDING },
      orderBy: [{ placedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        status: true,
        placedAt: true,
        promisedDeliveryAt: true,
        createdAt: true,
        customer: { select: { id: true, name: true } },
        primaryWarehouse: { select: { id: true, name: true } },
        items: {
          select: {
            id: true,
            productId: true,
            quantity: true,
            product: { select: { name: true } },
          },
        },
      },
    });

    const productIds = [...new Set(orders.flatMap((order) => order.items.map((item) => item.productId)))];
    const warehouseIds = [...new Set(orders.map((order) => order.primaryWarehouse.id))];
    const inventory = productIds.length > 0
      ? await this.prisma.warehouseInventory.findMany({
        where: { productId: { in: productIds }, warehouseId: { in: warehouseIds } },
        select: { productId: true, warehouseId: true, quantityOnHand: true, reservedQuantity: true },
      })
      : [];
    const inventoryByWarehouse = new Map<string, Map<string, typeof inventory[number]>>();
    for (const stock of inventory) {
      let products = inventoryByWarehouse.get(stock.warehouseId);
      if (!products) {
        products = new Map();
        inventoryByWarehouse.set(stock.warehouseId, products);
      }
      products.set(stock.productId, stock);
    }

    const now = new Date();
    return orders.flatMap((order) => {
      const risks: DashboardRiskDto[] = [];
      for (const item of order.items) {
        const stock = inventoryByWarehouse.get(order.primaryWarehouse.id)?.get(item.productId);
        if (!stock) {
          risks.push({
            type: 'INVENTORY_UNVERIFIED' as const,
            description: `No inventory record exists at ${order.primaryWarehouse.name}.`,
            productId: item.productId,
            productName: item.product.name,
            requestedQuantity: item.quantity,
            availableQuantity: null,
          });
          continue;
        }
        const availableQuantity = withAvailability(stock).availableQuantity;
        if (availableQuantity < item.quantity) {
          risks.push({
            type: 'STOCK_SHORTAGE' as const,
            description: `Insufficient available stock at ${order.primaryWarehouse.name}.`,
            productId: item.productId,
            productName: item.product.name,
            requestedQuantity: item.quantity,
            availableQuantity,
          });
        }
      }

      if (order.promisedDeliveryAt < now) {
        risks.push({
          type: 'OVERDUE_DELIVERY',
          description: 'The order is still pending after its promised delivery date.',
          productId: null,
          productName: null,
          requestedQuantity: null,
          availableQuantity: null,
        });
      }

      return risks.length > 0
        ? [{
          id: order.id,
          status: order.status,
          placedAt: order.placedAt,
          promisedDeliveryAt: order.promisedDeliveryAt,
          createdAt: order.createdAt,
          customer: order.customer,
          primaryWarehouse: order.primaryWarehouse,
          itemCount: order.items.length,
          risks,
        }]
        : [];
    }).slice(0, DASHBOARD_LIST_LIMIT);
  }
}
