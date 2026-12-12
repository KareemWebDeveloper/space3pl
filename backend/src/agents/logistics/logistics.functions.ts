import { OrderAnalysisService } from '../../business/orders/services/order-analysis.service';

type Order = Awaited<ReturnType<OrderAnalysisService['order']>>;

export async function getTransferRoutes(analysis: OrderAnalysisService, order: Order, maxRows: number) {
  const inventory = await analysis.inventory(order, maxRows);
  const origins = new Set(inventory.items.flatMap((item) => item.inventory
    .filter((stock) => stock.warehouseId !== order.primaryWarehouseId && stock.availableQuantity > 0)
    .map((stock) => stock.warehouseId)));
  return { coverage: 'RECORDED_STOCK_ONLY', transferRoutes: await analysis.routes(order, maxRows, [...origins]) };
}

export async function getShippingOptions(analysis: OrderAnalysisService, order: Order, maxRows: number) {
  const options = await analysis.shipping(order, maxRows, true);
  return {
    promisedDeliveryAt: order.promisedDeliveryAt.toISOString(),
    currency: order.currency,
    shippingOptions: options.map(({ id, durationHours, costCents, currency }) => ({
      id, durationHours, costCents, currency,
    })),
  };
}
