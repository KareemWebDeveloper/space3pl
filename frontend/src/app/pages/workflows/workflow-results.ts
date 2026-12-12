import type { InventoryResult, LogisticsResult, RouteEstimate, ShippingEstimate } from './workflows.types'

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
const text = (value: unknown): value is string => typeof value === 'string'
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const nullableNumber = (value: unknown): value is number | null => value === null || number(value)

function route(value: unknown): value is RouteEstimate {
  return record(value) && text(value.id) && text(value.originWarehouseId) && text(value.destinationWarehouseId) &&
    number(value.durationHours) && number(value.costCents) && text(value.currency)
}

function shipping(value: unknown): value is ShippingEstimate {
  return record(value) && text(value.id) && text(value.warehouseId) && text(value.destinationZone) &&
    text(value.serviceName) && number(value.durationHours) && number(value.costCents) && text(value.currency)
}

export function isInventoryResult(value: unknown): value is InventoryResult {
  if (!record(value) || !record(value.recommendation) || !record(value.evidence)) return false
  const { recommendation, evidence } = value
  return recommendation.version === 1 && text(recommendation.explanation) &&
    Array.isArray(recommendation.allocations) && recommendation.allocations.every((item: unknown) =>
      record(item) && text(item.productId) && text(item.warehouseId) && number(item.quantity)) &&
    text(evidence.primaryWarehouseId) && (evidence.primaryCanFulfill === null || typeof evidence.primaryCanFulfill === 'boolean') &&
    Array.isArray(evidence.items) && evidence.items.every((item: unknown) =>
      record(item) && text(item.productId) && number(item.requiredQuantity) && nullableNumber(item.primaryAvailable) &&
      nullableNumber(item.missingQuantity) && number(item.unallocatedQuantity) && Array.isArray(item.alternatives) &&
      item.alternatives.every((alternative: unknown) =>
        record(alternative) && text(alternative.warehouseId) && number(alternative.availableQuantity)))
}

export function isLogisticsResult(value: unknown): value is LogisticsResult {
  if (!record(value) || !record(value.recommendation) || !record(value.evidence)) return false
  const { recommendation, evidence } = value
  const strategy = recommendation.strategy
  return recommendation.version === 1 && text(recommendation.explanation) &&
    (strategy === null || (record(strategy) && Array.isArray(strategy.transferRouteIds) &&
      strategy.transferRouteIds.every(text) && text(strategy.shippingOptionId))) &&
    text(evidence.currency) && Array.isArray(evidence.transferRoutes) && evidence.transferRoutes.every(route) &&
    Array.isArray(evidence.shippingOptions) && evidence.shippingOptions.every(shipping) &&
    Array.isArray(evidence.selectedTransferRoutes) && evidence.selectedTransferRoutes.every(route) &&
    (evidence.selectedShippingOption === null || shipping(evidence.selectedShippingOption))
}
