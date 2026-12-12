const MAX_OUTPUT_BYTES = 64 * 1024;
export const MAX_ALLOCATIONS = 200;
export const MAX_ROUTES = 200;
const MAX_TEXT_LENGTH = 2000;
const MAX_ID_LENGTH = 200;

export interface InventoryFacts {
  primaryWarehouseId: string;
  items: {
    productId: string;
    quantity: number;
    inventory: { warehouseId: string; availableQuantity: number }[];
  }[];
}

export interface LogisticsFacts {
  primaryWarehouseId: string;
  destinationZone: string;
  currency: string;
  transferRoutes: {
    id: string;
    originWarehouseId: string;
    destinationWarehouseId: string;
    currency: string;
  }[];
  shippingOptions: {
    id: string;
    warehouseId: string;
    destinationZone: string;
    currency: string;
  }[];
}

export interface InventoryRecommendation {
  version: 1;
  allocations: { productId: string; warehouseId: string; quantity: number }[];
  explanation: string;
}

export interface LogisticsRecommendation {
  version: 1;
  strategy: { transferRouteIds: string[]; shippingOptionId: string } | null;
  explanation: string;
}

export const idSchema = { type: 'string', minLength: 1, maxLength: MAX_ID_LENGTH } as const;
export const explanationSchema = { type: 'string', minLength: 1, maxLength: MAX_TEXT_LENGTH } as const;

export class InvalidAgentRecommendationError extends Error {
  constructor() {
    super('Invalid agent recommendation');
    this.name = 'InvalidAgentRecommendationError';
  }
}

function invalid(): never {
  throw new InvalidAgentRecommendationError();
}

function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return invalid();
  const record = value as Record<string, unknown>;
  const actual = Object.keys(record);
  if (actual.length !== keys.length || keys.some((key) => !Object.hasOwn(record, key))) return invalid();
  return record;
}

function text(value: unknown, maxLength: number): string {
  if (typeof value !== 'string' || value.length > maxLength || value.trim().length === 0) return invalid();
  return value;
}

function header(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const result = object(value, keys);
  if (result.version !== 1) return invalid();
  text(result.explanation, MAX_TEXT_LENGTH);
  return result;
}

export function parseAgentOutput(raw: string): unknown {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > MAX_OUTPUT_BYTES) return invalid();
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) return invalid();
    throw error;
  }
}

export function validateInventoryRecommendation(value: unknown, facts: InventoryFacts): InventoryRecommendation {
  const result = header(value, ['version', 'allocations', 'explanation']);
  if (!Array.isArray(result.allocations) || result.allocations.length > MAX_ALLOCATIONS) return invalid();
  const allocated = new Map<string, number>();
  const used = new Map<string, Set<string>>();
  const allocations = result.allocations.map((entry: unknown) => {
    const allocation = object(entry, ['productId', 'warehouseId', 'quantity']);
    const productId = text(allocation.productId, MAX_ID_LENGTH);
    const warehouseId = text(allocation.warehouseId, MAX_ID_LENGTH);
    const quantity = allocation.quantity;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity <= 0) return invalid();
    const item = facts.items.find((candidate) => candidate.productId === productId);
    const stock = item?.inventory.find((candidate) => candidate.warehouseId === warehouseId);
    if (!item || !stock || quantity > stock.availableQuantity) return invalid();
    const warehouses = used.get(productId) ?? new Set<string>();
    if (warehouses.has(warehouseId)) return invalid();
    warehouses.add(warehouseId);
    used.set(productId, warehouses);
    const total = (allocated.get(productId) ?? 0) + quantity;
    if (!Number.isSafeInteger(total) || total > item.quantity) return invalid();
    allocated.set(productId, total);
    return { productId, warehouseId, quantity };
  });
  return { version: 1, allocations, explanation: text(result.explanation, MAX_TEXT_LENGTH) };
}

export function validateLogisticsRecommendation(
  value: unknown,
  inventoryValue: unknown,
  inventoryFacts: InventoryFacts,
  facts: LogisticsFacts,
): LogisticsRecommendation {
  const result = header(value, ['version', 'strategy', 'explanation']);
  const inventory = validateInventoryRecommendation(inventoryValue, inventoryFacts);
  if (facts.primaryWarehouseId !== inventoryFacts.primaryWarehouseId) return invalid();
  const explanation = text(result.explanation, MAX_TEXT_LENGTH);
  const fullyAllocated = inventoryFacts.items.length > 0 && inventoryFacts.items.every((item) =>
    inventory.allocations.filter((entry) => entry.productId === item.productId)
      .reduce((sum, entry) => sum + entry.quantity, 0) === item.quantity);
  const origins = new Set(inventory.allocations
    .filter((entry) => entry.warehouseId !== facts.primaryWarehouseId)
    .map((entry) => entry.warehouseId));
  const validId = (id: string) => id.length <= MAX_ID_LENGTH && id.trim().length > 0;
  const matchesShipping = (option: LogisticsFacts['shippingOptions'][number]) =>
    option.warehouseId === facts.primaryWarehouseId &&
    option.destinationZone === facts.destinationZone && option.currency === facts.currency;
  const matchesRoute = (route: LogisticsFacts['transferRoutes'][number], origin: string) =>
    route.originWarehouseId === origin && route.destinationWarehouseId === facts.primaryWarehouseId &&
    route.currency === facts.currency;

  if (result.strategy === null) {
    const hasShipping = facts.shippingOptions.some((option) => validId(option.id) && matchesShipping(option));
    const hasRoutes = [...origins].every((origin) =>
      facts.transferRoutes.some((route) => validId(route.id) && matchesRoute(route, origin)));
    if (fullyAllocated && hasShipping && hasRoutes) return invalid();
    return { version: 1, strategy: null, explanation };
  }

  const strategy = object(result.strategy, ['transferRouteIds', 'shippingOptionId']);
  if (!fullyAllocated) return invalid();
  if (!Array.isArray(strategy.transferRouteIds) || strategy.transferRouteIds.length > MAX_ROUTES) return invalid();
  const transferRouteIds = strategy.transferRouteIds.map((id: unknown) => text(id, MAX_ID_LENGTH));
  if (new Set(transferRouteIds).size !== transferRouteIds.length) return invalid();
  const shippingOptionId = text(strategy.shippingOptionId, MAX_ID_LENGTH);
  const shipping = facts.shippingOptions.find((option) => option.id === shippingOptionId);
  if (!shipping || !matchesShipping(shipping)) return invalid();
  const routed = new Set<string>();
  for (const id of transferRouteIds) {
    const route = facts.transferRoutes.find((candidate) => candidate.id === id);
    if (!route || !matchesRoute(route, route.originWarehouseId) || !origins.has(route.originWarehouseId) ||
        routed.has(route.originWarehouseId)) return invalid();
    routed.add(route.originWarehouseId);
  }
  if (routed.size !== origins.size) return invalid();
  return { version: 1, strategy: { transferRouteIds, shippingOptionId }, explanation };
}
