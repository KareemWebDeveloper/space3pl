import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';

type Order = Awaited<ReturnType<OrderAnalysisService['order']>>;

export async function getOrderInventory(analysis: OrderAnalysisService, order: Order, maxRows: number) {
  const inventory = await analysis.inventory(order, maxRows, true);
  return {
    primaryWarehouseId: order.primaryWarehouseId,
    items: inventory.items.map((item) => ({
      productId: item.productId, quantity: item.quantity,
      inventory: item.inventory.find((stock) => stock.warehouseId === order.primaryWarehouseId) ?? null,
    })),
  };
}

export async function findAlternativeStock(analysis: OrderAnalysisService, order: Order, maxRows: number) {
  const inventory = await analysis.inventory(order, maxRows);
  return { coverage: 'RECORDED_STOCK_ONLY', items: inventory.items.map((item) => ({
    productId: item.productId, quantity: item.quantity,
    alternatives: item.inventory.filter((stock) => stock.warehouseId !== order.primaryWarehouseId && stock.availableQuantity > 0),
  })) };
}
